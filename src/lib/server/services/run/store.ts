import { and, asc, desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { datasets, projects, prompts, runResults, runs, testCases } from '$lib/server/db/schema';
import { listTestCases } from '$lib/server/services/dataset';
import { getProject, isInProjectOf, UUID } from '$lib/server/services/project';
import { listPrompts } from '$lib/server/services/prompt';
import type {
	Prompt,
	ResultDetails,
	Run,
	RunDetails,
	RunResult,
	RunSummary,
	TestCase
} from '$lib/types/database';
import {
	buildRequest,
	describeProblems,
	findChanges,
	resolveAdditions,
	usesTestCase,
	type RunChanges,
	type RunErrorCause,
	type RunRequest,
	type RunStatus
} from '$lib/utils/run';
import type { ActiveRun, LastRun, RunOptions } from '$lib/utils/runSetup';
import type { Additions } from '$lib/utils/testCaseInputs';
import type { ReplyOutcome } from './reply';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type StartInput = { userId: string; request: RunRequest };
export type StartedRun = Pick<
	Run,
	'id' | 'projectId' | 'userId' | 'provider' | 'modelId' | 'modelName' | 'temperature'
>;
export type RunRefusal =
	| { status: 'dataset_not_found' }
	| { status: 'changed'; changes: RunChanges }
	| { status: 'invalid'; message: string }
	| { status: 'active'; activeRun: ActiveRun | null };
export type CreateRunResult = { status: 'started'; run: StartedRun } | RunRefusal;
export type RunEnd = {
	status: Exclude<RunStatus, 'running'>;
	errorCause?: RunErrorCause;
	errorMessage?: string;
};
export type NextResult = Pick<RunResult, 'id' | 'systemPrompt' | 'userMessage'>;
export type SavableOutcome = Exclude<ReplyOutcome, { status: 'canceled' }>;

// Thrown inside a transaction to undo it.
class Refused extends Error {
	readonly refusal: RunRefusal;
	constructor(refusal: RunRefusal) {
		super(refusal.status);
		this.refusal = refusal;
	}
}

function toRunRow({
	userId,
	request,
	dataset,
	prompt
}: StartInput & {
	dataset: { id: string; name: string; projectId: string };
	prompt: Prompt;
}): typeof runs.$inferInsert {
	return {
		projectId: dataset.projectId,
		userId,
		promptId: prompt.id,
		datasetId: dataset.id,
		promptName: prompt.name,
		systemPrompt: prompt.systemPrompt,
		userMessage: prompt.userMessage,
		datasetName: dataset.name,
		provider: request.modelId.split(':')[0],
		modelId: request.modelId,
		modelName: request.modelName,
		temperature: request.temperature,
		status: 'running',
		startedAt: new Date()
	};
}

type ResultRow = Omit<typeof runResults.$inferInsert, 'runId'>;
type PreparedResult = { ok: true; row: ResultRow } | { ok: false; message: string };

function prepareResult({
	prompt,
	testCase,
	additions,
	position
}: {
	prompt: Prompt;
	testCase: TestCase;
	additions: Additions;
	position: number;
}): PreparedResult {
	const resolved = resolveAdditions(prompt, testCase, additions);
	if (!resolved.ok) return resolved;
	const built = buildRequest(prompt, { ...testCase, variableValues: resolved.values });
	if (!built.ok) return built;
	const row: ResultRow = {
		testCaseId: testCase.id,
		position,
		name: testCase.name,
		note: testCase.note,
		template: built.template,
		variableValues: resolved.values,
		systemPrompt: built.systemPrompt,
		userMessage: built.userMessage,
		originalExchange: testCase.originalExchange,
		status: 'waiting'
	};
	return { ok: true, row };
}

// Refuses the whole run and names every test case that has a problem.
function prepareResults(prompt: Prompt, cases: TestCase[], request: RunRequest): ResultRow[] {
	if (!usesTestCase(prompt)) {
		const message = "This prompt doesn't use anything from the test cases.";
		throw new Refused({ status: 'invalid', message });
	}
	const additionsById = new Map(request.testCases.map(({ id, additions }) => [id, additions]));
	const prepared = cases.map((testCase, position) => {
		const additions = additionsById.get(testCase.id) ?? {};
		return prepareResult({ prompt, testCase, additions, position });
	});
	const problems = prepared.flatMap((result, index) =>
		result.ok ? [] : [{ name: cases[index].name, message: result.message }]
	);
	if (problems.length > 0) {
		throw new Refused({ status: 'invalid', message: describeProblems(problems) });
	}
	return prepared.flatMap((result) => (result.ok ? [result.row] : []));
}

async function copyIntoRun(tx: Transaction, input: StartInput): Promise<StartedRun> {
	const { userId, request } = input;
	// Locks the project, so it can't be deleted before the run is in.
	const [dataset] = await tx
		.select({ id: datasets.id, name: datasets.name, projectId: datasets.projectId })
		.from(datasets)
		.innerJoin(projects, eq(projects.id, datasets.projectId))
		.where(and(eq(datasets.id, request.datasetId), eq(projects.userId, userId)))
		.for('share', { of: projects });
	if (!dataset) throw new Refused({ status: 'dataset_not_found' });

	const [prompt] = await tx
		.select()
		.from(prompts)
		.where(and(eq(prompts.id, request.prompt.id), eq(prompts.projectId, dataset.projectId)));
	const ids = request.testCases.map(({ id }) => id);
	// The same order as on the dataset page.
	const cases = await tx
		.select()
		.from(testCases)
		.where(and(eq(testCases.datasetId, dataset.id), inArray(testCases.id, ids)))
		.orderBy(desc(testCases.createdAt));

	const changes = findChanges(request, { prompt, testCases: cases });
	if (changes) throw new Refused({ status: 'changed', changes });

	const rows = prepareResults(prompt, cases, request);
	const [run] = await tx
		.insert(runs)
		.values(toRunRow({ userId, request, dataset, prompt }))
		// Only the index for one active run can conflict.
		.onConflictDoNothing()
		.returning();
	if (!run) throw new Refused({ status: 'active', activeRun: null });
	await tx.insert(runResults).values(rows.map((row) => ({ ...row, runId: run.id })));
	return run;
}

export async function createRun(input: StartInput): Promise<CreateRunResult> {
	const { userId, request } = input;
	if (!UUID.test(request.datasetId)) return { status: 'dataset_not_found' };
	if (![request.prompt, ...request.testCases].every(({ id }) => UUID.test(id))) {
		return { status: 'invalid', message: 'The prompt or a test case has an invalid ID.' };
	}
	try {
		return { status: 'started', run: await db.transaction((tx) => copyIntoRun(tx, input)) };
	} catch (error) {
		if (!(error instanceof Refused)) throw error;
		if (error.refusal.status !== 'active') return error.refusal;
		return { status: 'active', activeRun: await getActiveRun(userId) };
	}
}

// Every change locks the run first, so Stop and a finishing reply can't cross.
async function lockActiveRun(tx: Transaction, runId: string): Promise<boolean> {
	const locked = await tx
		.select({ id: runs.id })
		.from(runs)
		.where(and(eq(runs.id, runId), eq(runs.status, 'running')))
		.for('update');
	return locked.length > 0;
}

// Ends only what is still running, so the first reason stays.
async function endRuns(which: SQL | undefined, end: RunEnd): Promise<string[]> {
	return db.transaction(async (tx) => {
		const ended = await tx
			.update(runs)
			.set({ ...end, endedAt: new Date() })
			.where(and(which, eq(runs.status, 'running')))
			.returning({ id: runs.id });
		const ids = ended.map(({ id }) => id);
		if (ids.length === 0) return ids;
		await tx
			.update(runResults)
			.set({ status: 'not_run' })
			.where(
				and(inArray(runResults.runId, ids), inArray(runResults.status, ['waiting', 'running']))
			);
		return ids;
	});
}

export async function startNextResult(runId: string): Promise<NextResult | null> {
	return db.transaction(async (tx) => {
		if (!(await lockActiveRun(tx, runId))) return null;
		const [next] = await tx
			.select({
				id: runResults.id,
				systemPrompt: runResults.systemPrompt,
				userMessage: runResults.userMessage
			})
			.from(runResults)
			.where(and(eq(runResults.runId, runId), eq(runResults.status, 'waiting')))
			.orderBy(asc(runResults.position))
			.limit(1);
		if (!next) return null;
		await tx.update(runResults).set({ status: 'running' }).where(eq(runResults.id, next.id));
		return next;
	});
}

// Called just before the request. False means that the run has ended, so nothing must be sent.
export async function markSent({
	runId,
	resultId
}: {
	runId: string;
	resultId: string;
}): Promise<boolean> {
	return db.transaction(async (tx) => {
		if (!(await lockActiveRun(tx, runId))) return false;
		await tx
			.update(runResults)
			.set({ startedAt: new Date() })
			.where(and(eq(runResults.id, resultId), eq(runResults.runId, runId)));
		return true;
	});
}

function toOutcomeRow(outcome: SavableOutcome): Partial<typeof runResults.$inferInsert> {
	if (outcome.status === 'done') return outcome;
	const { status, cause, message, totalLatencyMs } = outcome;
	return { status, errorCause: cause, errorMessage: message, totalLatencyMs };
}

// False means that the run has ended, so nothing was saved.
export async function saveOutcome(input: {
	runId: string;
	resultId: string;
	outcome: SavableOutcome;
}): Promise<boolean> {
	const { runId, resultId, outcome } = input;
	return db.transaction(async (tx) => {
		if (!(await lockActiveRun(tx, runId))) return false;
		await tx
			.update(runResults)
			.set(toOutcomeRow(outcome))
			.where(and(eq(runResults.id, resultId), eq(runResults.runId, runId)));
		return true;
	});
}

export async function finishRun(runId: string, end: RunEnd): Promise<void> {
	await endRuns(eq(runs.id, runId), end);
}

function isOwnRun(id: string, userId: string): SQL | undefined {
	return and(eq(runs.id, id), isInProjectOf(userId, runs.projectId));
}

export async function stopOwnRun(runId: string, userId: string): Promise<string[]> {
	if (!UUID.test(runId)) return [];
	return endRuns(isOwnRun(runId, userId), { status: 'stopped' });
}

export async function interruptActiveRuns(): Promise<void> {
	await endRuns(undefined, { status: 'interrupted' });
}

// Lists never load the texts, which are private and can be long.
const SUMMARY = {
	id: runs.id,
	projectId: runs.projectId,
	promptName: runs.promptName,
	datasetName: runs.datasetName,
	provider: runs.provider,
	modelId: runs.modelId,
	modelName: runs.modelName,
	temperature: runs.temperature,
	status: runs.status,
	errorCause: runs.errorCause,
	startedAt: runs.startedAt,
	endedAt: runs.endedAt,
	total: sql<number>`count(*)::int`,
	finished: sql<number>`count(*) filter (where ${runResults.status} in ('done', 'error'))::int`,
	errors: sql<number>`count(*) filter (where ${runResults.status} = 'error')::int`
};

export async function listRuns(projectId: string, userId: string): Promise<RunSummary[] | null> {
	if (!(await getProject(projectId, userId))) return null;
	return db
		.select(SUMMARY)
		.from(runs)
		.innerJoin(runResults, eq(runResults.runId, runs.id))
		.where(eq(runs.projectId, projectId))
		.groupBy(runs.id)
		.orderBy(desc(runs.startedAt));
}

export async function getRun(id: string, userId: string): Promise<RunDetails | null> {
	if (!UUID.test(id)) return null;
	const [run] = await db
		.select({ ...SUMMARY, datasetId: runs.datasetId, errorMessage: runs.errorMessage })
		.from(runs)
		.innerJoin(runResults, eq(runResults.runId, runs.id))
		.where(isOwnRun(id, userId))
		.groupBy(runs.id);
	if (!run) return null;
	const results = await db
		.select({
			id: runResults.id,
			name: runResults.name,
			status: runResults.status,
			errorCause: runResults.errorCause,
			finishReason: runResults.finishReason,
			isEmpty: sql<boolean>`coalesce(${runResults.reply} !~ '\\S', false)`,
			startedAt: runResults.startedAt,
			totalLatencyMs: runResults.totalLatencyMs,
			inputTokens: runResults.inputTokens,
			outputTokens: runResults.outputTokens
		})
		.from(runResults)
		.where(eq(runResults.runId, id))
		.orderBy(asc(runResults.position));
	return { ...run, results };
}

export async function getResult(input: {
	runId: string;
	resultId: string;
	userId: string;
}): Promise<ResultDetails | null> {
	const { runId, resultId, userId } = input;
	if (!UUID.test(runId) || !UUID.test(resultId)) return null;
	const [found] = await db
		.select({
			result: runResults,
			prompt: {
				id: runs.promptId,
				systemPrompt: runs.systemPrompt,
				userMessage: runs.userMessage
			}
		})
		.from(runResults)
		.innerJoin(runs, eq(runs.id, runResults.runId))
		.where(and(eq(runResults.id, resultId), isOwnRun(runId, userId)));
	return found ? { ...found.result, prompt: found.prompt } : null;
}

export async function deleteRun(
	id: string,
	userId: string
): Promise<'deleted' | 'not_found' | 'active'> {
	if (!UUID.test(id)) return 'not_found';
	const deleted = await db
		.delete(runs)
		.where(and(isOwnRun(id, userId), ne(runs.status, 'running')))
		.returning({ id: runs.id });
	if (deleted.length > 0) return 'deleted';
	const [active] = await db.select({ id: runs.id }).from(runs).where(isOwnRun(id, userId));
	return active ? 'active' : 'not_found';
}

// The only query that uses the run's own user, because the limit covers all projects.
export async function getActiveRun(userId: string): Promise<ActiveRun | null> {
	const [active] = await db
		.select({
			id: runs.id,
			projectId: runs.projectId,
			projectName: projects.name,
			promptName: runs.promptName,
			datasetName: runs.datasetName
		})
		.from(runs)
		.innerJoin(projects, eq(projects.id, runs.projectId))
		.where(and(eq(runs.userId, userId), eq(runs.status, 'running')));
	return active ?? null;
}

// The caller has checked that the dataset is the user's.
async function getLastRun(datasetId: string): Promise<LastRun | null> {
	const [last] = await db
		.select({
			id: runs.id,
			promptId: runs.promptId,
			userMessage: runs.userMessage,
			modelId: runs.modelId,
			temperature: runs.temperature,
			startedAt: runs.startedAt
		})
		.from(runs)
		.where(eq(runs.datasetId, datasetId))
		.orderBy(desc(runs.startedAt))
		.limit(1);
	if (!last) return null;
	const { id, ...choices } = last;
	const results = await db
		.select({ testCaseId: runResults.testCaseId })
		.from(runResults)
		.where(eq(runResults.runId, id));
	return { ...choices, testCaseIds: results.map(({ testCaseId }) => testCaseId) };
}

export async function getRunOptions(datasetId: string, userId: string): Promise<RunOptions | null> {
	if (!UUID.test(datasetId)) return null;
	const [dataset] = await db
		.select({ projectId: datasets.projectId })
		.from(datasets)
		.where(and(eq(datasets.id, datasetId), isInProjectOf(userId, datasets.projectId)));
	if (!dataset) return null;
	const [prompts, testCases, lastRun, activeRun] = await Promise.all([
		listPrompts(dataset.projectId, userId),
		listTestCases(datasetId, userId),
		getLastRun(datasetId),
		getActiveRun(userId)
	]);
	// Null means that it was deleted since the check above.
	return prompts && testCases && { prompts, testCases, lastRun, activeRun };
}
