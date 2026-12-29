import { and, asc, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/server/db';
import {
	assistantResponses,
	conversations,
	datasets,
	messages,
	testCases
} from '$lib/server/db/schema';
import { getProject, isInProjectOf, isUniqueViolation, UUID } from '$lib/server/services/project';
import type {
	Dataset,
	DatasetSummary,
	Message,
	SavedTestCase,
	TestCase,
	TestCaseSummary
} from '$lib/types/database';
import { DEFAULT_SYSTEM_PROMPT } from '$lib/utils/chatSettings';
import type { DatasetChoice, NewTestCase, TestCaseEdit, TestCaseRequest } from '$lib/utils/dataset';
import {
	checkInputs,
	getBlocksText,
	mergeValues,
	type Additions,
	type TestCaseInputs
} from '$lib/utils/testCaseInputs';
import { findVariables, sortNames } from '$lib/utils/variables';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type SaveRefusal =
	| 'message_not_found'
	| 'not_allowed'
	| 'no_reply'
	| 'dataset_not_found'
	| 'dataset_name_taken'
	| 'name_taken';
export type SaveTestCaseResult =
	| { status: 'saved'; saved: SavedTestCase }
	| { status: SaveRefusal };
export type CreateDatasetResult =
	| { status: 'created'; dataset: Dataset }
	| { status: 'not_found' }
	| { status: 'name_taken' };
export type CreateTestCaseResult =
	| { status: 'saved'; saved: SavedTestCase }
	| { status: 'not_found' }
	| { status: 'name_taken' };
export type RenameDatasetResult =
	| { status: 'renamed'; dataset: Dataset }
	| { status: 'not_found' }
	| { status: 'name_taken' };
export type UpdateTestCaseResult =
	| { status: 'saved'; testCase: TestCaseSummary }
	| { status: 'not_found' }
	| { status: 'changed' }
	| { status: 'name_taken' };
export type SaveValuesResult =
	| { status: 'saved'; testCase: TestCaseSummary }
	| { status: 'not_found' }
	| { status: 'changed' }
	| { status: 'invalid'; message: string };

// Thrown inside a transaction to undo it.
class Refused extends Error {
	readonly status: SaveRefusal;
	constructor(status: SaveRefusal) {
		super(status);
		this.status = status;
	}
}

// Thrown to undo the dataset's new date when the test case is gone.
class TestCaseGone extends Error {}

// Thrown to undo the dataset's new date when the user saw an older version.
class TestCaseChanged extends Error {}

// Thrown to undo the dataset's new date when the new values can't be saved.
class InvalidValues extends Error {}

// The names are read in the database, so a list never loads the values.
const SUMMARY = {
	id: testCases.id,
	datasetId: testCases.datasetId,
	name: testCases.name,
	note: testCases.note,
	createdAt: testCases.createdAt,
	updatedAt: testCases.updatedAt,
	variableNames: sql<string[]>`array(select jsonb_object_keys(${testCases.variableValues}))`,
	template: testCases.template,
	hasPlainText: sql<boolean>`${testCases.plainText} is not null`
};

type SummaryRow = Omit<TestCaseSummary, 'messageKind' | 'templateNames'> & {
	template: string | null;
	hasPlainText: boolean;
};

// Takes the names from the template and leaves its text out.
function toSummary({ template, hasPlainText, ...row }: SummaryRow): TestCaseSummary {
	const messageKind = hasPlainText ? 'plain' : template === null ? 'none' : 'template';
	const variableNames = sortNames(row.variableNames);
	return { ...row, variableNames, messageKind, templateNames: findVariables(template ?? '') };
}

function isOwnDataset(id: string, userId: string): SQL | undefined {
	return and(eq(datasets.id, id), isInProjectOf(userId, datasets.projectId));
}

export async function listDatasets(
	projectId: string,
	userId: string
): Promise<DatasetSummary[] | null> {
	if (!(await getProject(projectId, userId))) return null;
	return db
		.select({
			id: datasets.id,
			projectId: datasets.projectId,
			name: datasets.name,
			createdAt: datasets.createdAt,
			updatedAt: datasets.updatedAt,
			testCaseCount: count(testCases.id)
		})
		.from(datasets)
		.leftJoin(testCases, eq(testCases.datasetId, datasets.id))
		.where(eq(datasets.projectId, projectId))
		.groupBy(datasets.id)
		.orderBy(desc(datasets.updatedAt));
}

export async function createDataset(input: {
	projectId: string;
	userId: string;
	name: string;
}): Promise<CreateDatasetResult> {
	const { projectId, userId, name } = input;
	if (!(await getProject(projectId, userId))) return { status: 'not_found' };
	const now = new Date();
	const [dataset] = await db
		.insert(datasets)
		.values({ projectId, name, createdAt: now, updatedAt: now })
		.onConflictDoNothing()
		.returning();
	return dataset ? { status: 'created', dataset } : { status: 'name_taken' };
}

export async function renameDataset(input: {
	id: string;
	userId: string;
	name: string;
}): Promise<RenameDatasetResult> {
	const { id, userId, name } = input;
	if (!UUID.test(id)) return { status: 'not_found' };
	try {
		const [dataset] = await db
			.update(datasets)
			.set({ name, updatedAt: new Date() })
			.where(isOwnDataset(id, userId))
			.returning();
		return dataset ? { status: 'renamed', dataset } : { status: 'not_found' };
	} catch (error) {
		if (isUniqueViolation(error)) return { status: 'name_taken' };
		throw error;
	}
}

export async function deleteDataset(id: string, userId: string): Promise<boolean> {
	if (!UUID.test(id)) return false;
	const deleted = await db
		.delete(datasets)
		.where(isOwnDataset(id, userId))
		.returning({ id: datasets.id });
	return deleted.length > 0;
}

async function findSource(
	tx: Transaction,
	{ userId, messageId, modelId }: { userId: string; messageId: string; modelId: string }
) {
	if (!UUID.test(messageId)) throw new Refused('message_not_found');
	const [source] = await tx
		.select({
			message: {
				id: messages.id,
				conversationId: messages.conversationId,
				content: messages.content,
				template: messages.template,
				variableValues: messages.variableValues
			},
			chat: {
				projectId: conversations.projectId,
				systemPrompt: conversations.systemPrompt,
				temperature: conversations.temperature
			},
			reply: {
				modelId: assistantResponses.modelId,
				modelName: assistantResponses.modelName,
				content: assistantResponses.content,
				finishReason: assistantResponses.finishReason
			}
		})
		.from(messages)
		.innerJoin(conversations, eq(conversations.id, messages.conversationId))
		.leftJoin(
			assistantResponses,
			and(eq(assistantResponses.messageId, messages.id), eq(assistantResponses.modelId, modelId))
		)
		.where(and(eq(messages.id, messageId), isInProjectOf(userId)));
	if (!source) throw new Refused('message_not_found');
	return source;
}

async function isFirstMessage(
	tx: Transaction,
	{ id, conversationId }: { id: string; conversationId: string }
): Promise<boolean> {
	const [first] = await tx
		.select({ id: messages.id })
		.from(messages)
		.where(eq(messages.conversationId, conversationId))
		.orderBy(asc(messages.createdAt))
		.limit(1);
	return first?.id === id;
}

// Updating the date also locks the row, so the dataset can't be deleted before the test case is in.
async function openDataset(
	tx: Transaction,
	{ projectId, choice, now }: { projectId: string; choice: DatasetChoice; now: Date }
): Promise<Dataset> {
	if ('name' in choice) {
		const [created] = await tx
			.insert(datasets)
			.values({ projectId, name: choice.name, createdAt: now, updatedAt: now })
			.onConflictDoNothing()
			.returning();
		if (!created) throw new Refused('dataset_name_taken');
		return created;
	}
	if (!UUID.test(choice.id)) throw new Refused('dataset_not_found');
	const [dataset] = await tx
		.update(datasets)
		.set({ updatedAt: now })
		.where(and(eq(datasets.id, choice.id), eq(datasets.projectId, projectId)))
		.returning();
	if (!dataset) throw new Refused('dataset_not_found');
	return dataset;
}

// A message without a template was sent as typed, so its braces are text.
function toInputs({
	content,
	template,
	variableValues
}: Pick<Message, 'content' | 'template' | 'variableValues'>): TestCaseInputs {
	if (template === null) {
		return { plainText: getBlocksText(content), template: null, variableValues: {} };
	}
	return { plainText: null, template, variableValues: variableValues ?? {} };
}

async function copyMessage(
	tx: Transaction,
	{ userId, request }: { userId: string; request: TestCaseRequest }
): Promise<SavedTestCase> {
	const { messageId, modelId, name, note } = request;
	const { message, chat, reply } = await findSource(tx, { userId, messageId, modelId });
	if (!(await isFirstMessage(tx, message))) throw new Refused('not_allowed');
	if (!reply) throw new Refused('no_reply');

	const inputs = toInputs(message);
	const now = new Date();
	// The message's project, so a dataset of another project counts as missing.
	const dataset = await openDataset(tx, {
		projectId: chat.projectId,
		choice: request.dataset,
		now
	});
	const [testCase] = await tx
		.insert(testCases)
		.values({
			datasetId: dataset.id,
			name,
			note,
			...inputs,
			originalExchange: {
				systemPrompt: chat.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
				...inputs,
				temperature: chat.temperature,
				modelId: reply.modelId,
				modelName: reply.modelName,
				reply: reply.content,
				finishReason: reply.finishReason
			},
			createdAt: now,
			updatedAt: now
		})
		.onConflictDoNothing()
		.returning(SUMMARY);
	if (!testCase) throw new Refused('name_taken');
	return { testCase: toSummary(testCase), dataset };
}

export async function saveTestCase(input: {
	userId: string;
	request: TestCaseRequest;
}): Promise<SaveTestCaseResult> {
	try {
		const saved = await db.transaction((tx) => copyMessage(tx, input));
		return { status: 'saved', saved };
	} catch (error) {
		if (error instanceof Refused) return { status: error.status };
		throw error;
	}
}

export async function createTestCase(input: {
	userId: string;
	datasetId: string;
	values: NewTestCase;
}): Promise<CreateTestCaseResult> {
	const { userId, datasetId, values } = input;
	if (!UUID.test(datasetId)) return { status: 'not_found' };
	const { name, note, inputs } = values;
	const now = new Date();
	try {
		return await db.transaction(async (tx) => {
			const [dataset] = await tx
				.update(datasets)
				.set({ updatedAt: now })
				.where(isOwnDataset(datasetId, userId))
				.returning();
			if (!dataset) return { status: 'not_found' };
			const [testCase] = await tx
				.insert(testCases)
				.values({
					datasetId,
					name,
					note,
					...inputs,
					originalExchange: null,
					createdAt: now,
					updatedAt: now
				})
				.returning(SUMMARY);
			return { status: 'saved', saved: { testCase: toSummary(testCase), dataset } };
		});
	} catch (error) {
		if (isUniqueViolation(error)) return { status: 'name_taken' };
		throw error;
	}
}

export async function listTestCases(
	datasetId: string,
	userId: string
): Promise<TestCaseSummary[] | null> {
	if (!UUID.test(datasetId)) return null;
	const [dataset] = await db
		.select({ id: datasets.id })
		.from(datasets)
		.where(isOwnDataset(datasetId, userId));
	if (!dataset) return null;
	const rows = await db
		.select(SUMMARY)
		.from(testCases)
		.where(eq(testCases.datasetId, datasetId))
		.orderBy(desc(testCases.createdAt));
	return rows.map(toSummary);
}

export async function getTestCase(id: string, userId: string): Promise<TestCase | null> {
	if (!UUID.test(id)) return null;
	const ownDatasets = db
		.select({ id: datasets.id })
		.from(datasets)
		.where(isInProjectOf(userId, datasets.projectId));
	const [testCase] = await db
		.select()
		.from(testCases)
		.where(and(eq(testCases.id, id), inArray(testCases.datasetId, ownDatasets)));
	return testCase ?? null;
}

async function touchDatasetOf(
	tx: Transaction,
	{ testCaseId, userId, now }: { testCaseId: string; userId: string; now: Date }
): Promise<boolean> {
	const datasetId = tx
		.select({ id: testCases.datasetId })
		.from(testCases)
		.where(eq(testCases.id, testCaseId));
	const touched = await tx
		.update(datasets)
		.set({ updatedAt: now })
		.where(and(inArray(datasets.id, datasetId), isInProjectOf(userId, datasets.projectId)))
		.returning({ id: datasets.id });
	return touched.length > 0;
}

// Updates the dataset first, as saving does, so two requests can't block each other.
// Null means the user has no such test case.
async function changeTestCase<T>(
	{ id, userId }: { id: string; userId: string },
	change: (tx: Transaction, now: Date) => Promise<T | undefined>
): Promise<T | null> {
	if (!UUID.test(id)) return null;
	const now = new Date();
	try {
		return await db.transaction(async (tx) => {
			if (!(await touchDatasetOf(tx, { testCaseId: id, userId, now }))) return null;
			const changed = await change(tx, now);
			if (!changed) throw new TestCaseGone();
			return changed;
		});
	} catch (error) {
		if (error instanceof TestCaseGone) return null;
		throw error;
	}
}

// The dataset's row is locked by now, so nothing can change between this check and the update.
async function readVersion(
	tx: Transaction,
	{ id, updatedAt }: { id: string; updatedAt: string }
): Promise<TestCaseInputs> {
	const [current] = await tx
		.select({
			plainText: testCases.plainText,
			template: testCases.template,
			variableValues: testCases.variableValues,
			updatedAt: testCases.updatedAt
		})
		.from(testCases)
		.where(eq(testCases.id, id));
	if (!current) throw new TestCaseGone();
	if (current.updatedAt.getTime() !== Date.parse(updatedAt)) throw new TestCaseChanged();
	return current;
}

export async function updateTestCase(input: {
	id: string;
	userId: string;
	edit: TestCaseEdit;
}): Promise<UpdateTestCaseResult> {
	const { id, edit } = input;
	const { updatedAt, name, note, inputs } = edit;
	try {
		const testCase = await changeTestCase(input, async (tx, now) => {
			await readVersion(tx, { id, updatedAt });
			const [updated] = await tx
				.update(testCases)
				.set({ name, note, ...inputs, updatedAt: now })
				.where(eq(testCases.id, id))
				.returning(SUMMARY);
			return updated;
		});
		return testCase ? { status: 'saved', testCase: toSummary(testCase) } : { status: 'not_found' };
	} catch (error) {
		if (error instanceof TestCaseChanged) return { status: 'changed' };
		if (isUniqueViolation(error)) return { status: 'name_taken' };
		throw error;
	}
}

function addValues(current: TestCaseInputs, additions: Additions): TestCaseInputs {
	const merged = mergeValues(current.variableValues, additions);
	if (!merged.ok) throw new InvalidValues(merged.message);
	const checked = checkInputs({ ...current, variableValues: merged.values });
	if (!checked.ok) throw new InvalidValues(checked.message);
	return checked.inputs;
}

// Never writes the message, so a prompt's text can't replace it.
export async function saveTestCaseValues(input: {
	id: string;
	userId: string;
	updatedAt: string;
	values: Additions;
}): Promise<SaveValuesResult> {
	const { id, updatedAt, values } = input;
	try {
		const testCase = await changeTestCase(input, async (tx, now) => {
			const { variableValues } = addValues(await readVersion(tx, { id, updatedAt }), values);
			const [updated] = await tx
				.update(testCases)
				.set({ variableValues, updatedAt: now })
				.where(eq(testCases.id, id))
				.returning(SUMMARY);
			return updated;
		});
		return testCase ? { status: 'saved', testCase: toSummary(testCase) } : { status: 'not_found' };
	} catch (error) {
		if (error instanceof TestCaseChanged) return { status: 'changed' };
		if (error instanceof InvalidValues) return { status: 'invalid', message: error.message };
		throw error;
	}
}

export async function deleteTestCase(id: string, userId: string): Promise<boolean> {
	const deleted = await changeTestCase({ id, userId }, async (tx) => {
		const [row] = await tx
			.delete(testCases)
			.where(eq(testCases.id, id))
			.returning({ id: testCases.id });
		return row;
	});
	return deleted !== null;
}
