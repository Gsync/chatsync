import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { continuesAfter } from '$lib/utils/run';
import { generateReply } from './reply';
import {
	createRun,
	finishRun,
	markSent,
	saveOutcome,
	startNextResult,
	stopOwnRun,
	type RunEnd,
	type RunRefusal,
	type StartedRun,
	type StartInput
} from './store';

const RETRY_MS = 5_000;
const NOT_SAVED: RunEnd = {
	status: 'failed',
	errorCause: 'not_saved',
	errorMessage: "A result couldn't be saved, so the run was stopped."
};

export type StartRunResult = { status: 'started'; id: string } | RunRefusal;

// The runs that this process is working on. ChatSync runs as one process.
const working = new Map<string, { projectId: string; controller: AbortController }>();

function logFailure(runId: string, error: unknown): void {
	console.error(`[run ${runId}] ${summarizeError(error)}`);
}

async function sendRequests(run: StartedRun, signal: AbortSignal): Promise<RunEnd> {
	let next = await startNextResult(run.id);
	while (next) {
		const { id: resultId, systemPrompt, userMessage } = next;
		const { userId, modelId, modelName, temperature } = run;
		const outcome = await generateReply({
			userId,
			modelId,
			modelName,
			temperature,
			systemPrompt,
			userMessage,
			signal,
			onSend: () => markSent({ runId: run.id, resultId })
		});
		// Stop has already ended the run, so this status is never saved.
		if (outcome.status === 'canceled') return { status: 'stopped' };
		if (!(await saveOutcome({ runId: run.id, resultId, outcome }))) return { status: 'stopped' };
		if (outcome.status === 'error' && !continuesAfter(outcome.cause)) {
			return { status: 'failed', errorCause: outcome.cause, errorMessage: outcome.message };
		}
		next = await startNextResult(run.id);
	}
	return { status: 'completed' };
}

// Keeps trying, because a run that stays active would block the account until a restart.
async function finishWhenPossible(runId: string, end: RunEnd): Promise<void> {
	for (;;) {
		try {
			await finishRun(runId, end);
			return;
		} catch (error) {
			logFailure(runId, error);
			await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
		}
	}
}

async function work(run: StartedRun, signal: AbortSignal): Promise<void> {
	const end = await sendRequests(run, signal).catch((error) => {
		logFailure(run.id, error);
		return NOT_SAVED;
	});
	await finishWhenPossible(run.id, end);
	working.delete(run.id);
}

export async function startRun(input: StartInput): Promise<StartRunResult> {
	const result = await createRun(input);
	if (result.status !== 'started') return result;
	const { run } = result;
	const controller = new AbortController();
	working.set(run.id, { projectId: run.projectId, controller });
	// Not awaited: the run goes on after this request has been answered.
	void work(run, controller.signal);
	return { status: 'started', id: run.id };
}

export async function stopRun(id: string, userId: string): Promise<void> {
	const [stopped] = await stopOwnRun(id, userId);
	if (stopped) working.get(stopped)?.controller.abort();
}

// Call it after the project is deleted. Its rows are gone, so nothing more is saved.
export function cancelRunsOf(projectId: string): void {
	for (const run of working.values()) {
		if (run.projectId === projectId) run.controller.abort();
	}
}
