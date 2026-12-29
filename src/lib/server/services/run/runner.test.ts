import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReplyOutcome, ReplyRequest } from './reply';
import { cancelRunsOf, startRun, stopRun } from './runner';

const store = vi.hoisted(() => ({
	createRun: vi.fn(),
	startNextResult: vi.fn(),
	markSent: vi.fn(),
	saveOutcome: vi.fn(),
	finishRun: vi.fn(),
	stopOwnRun: vi.fn()
}));
const { generateReply } = vi.hoisted(() => ({ generateReply: vi.fn() }));
vi.mock('./store', () => store);
vi.mock('./reply', () => ({ generateReply }));

const DONE = { status: 'done', reply: 'Good' } as ReplyOutcome;
const error = (cause: string) =>
	({ status: 'error', cause, message: 'Why it failed', totalLatencyMs: 5 }) as ReplyOutcome;

function prepareRun(id: string, { projectId = 'p1', results = 3 } = {}): void {
	const run = { id, projectId, userId: 'u1', provider: 'ollama', modelId: 'ollama:a' };
	store.createRun.mockResolvedValueOnce({
		status: 'started',
		run: { ...run, modelName: 'A', temperature: null }
	});
	const waiting = Array.from({ length: results }, (_, index) => ({
		id: `${id}-${index}`,
		systemPrompt: '',
		userMessage: `Message ${index}`
	}));
	const next = store.startNextResult.getMockImplementation();
	store.startNextResult.mockImplementation(async (runId: string) =>
		runId === id ? (waiting.shift() ?? null) : next?.(runId)
	);
}

const start = () => startRun({ userId: 'u1', request: {} as never });
const savedIds = () => store.saveOutcome.mock.calls.map(([{ resultId }]) => resultId);
const signals = (): AbortSignal[] =>
	generateReply.mock.calls.map(([request]: ReplyRequest[]) => request.signal);

// Like the real one, it answers only when it is aborted.
function waitForAbort({ signal }: ReplyRequest): Promise<ReplyOutcome> {
	return new Promise((resolve) =>
		signal.addEventListener('abort', () => resolve({ status: 'canceled' }))
	);
}

beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	generateReply.mockResolvedValue(DONE);
	store.saveOutcome.mockResolvedValue(true);
});

afterEach(() => {
	vi.useRealTimers();
});

it('sends one request at a time and saves the replies in order', async () => {
	prepareRun('r1');
	let open = 0;
	let mostOpen = 0;
	generateReply.mockImplementation(async () => {
		mostOpen = Math.max(mostOpen, ++open);
		await Promise.resolve();
		open--;
		return DONE;
	});

	expect(await start()).toEqual({ status: 'started', id: 'r1' });
	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(savedIds()).toEqual(['r1-0', 'r1-1', 'r1-2']);
	expect(mostOpen).toBe(1);
	expect(store.finishRun).toHaveBeenCalledExactlyOnceWith('r1', { status: 'completed' });
});

it('goes on after a text that is too long', async () => {
	prepareRun('r1', { results: 2 });
	generateReply.mockResolvedValueOnce(error('too_long'));
	await start();

	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(savedIds()).toEqual(['r1-0', 'r1-1']);
	expect(store.finishRun).toHaveBeenCalledWith('r1', { status: 'completed' });
});

it('fails after an error that would also affect the next requests', async () => {
	prepareRun('r1');
	generateReply.mockResolvedValue(error('key'));
	await start();

	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(savedIds()).toEqual(['r1-0']);
	expect(generateReply).toHaveBeenCalledOnce();
	expect(store.finishRun).toHaveBeenCalledWith('r1', {
		status: 'failed',
		errorCause: 'key',
		errorMessage: 'Why it failed'
	});
});

it('cancels the request when the user stops the run', async () => {
	prepareRun('r1');
	generateReply.mockImplementation(waitForAbort);
	store.stopOwnRun.mockResolvedValue(['r1']);
	await start();
	await vi.waitFor(() => expect(generateReply).toHaveBeenCalled());
	await stopRun('r1', 'u1');

	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(store.stopOwnRun).toHaveBeenCalledWith('r1', 'u1');
	expect(signals()[0].aborted).toBe(true);
	expect(store.saveOutcome).not.toHaveBeenCalled();
	expect(generateReply).toHaveBeenCalledOnce();
});

it('saves nothing when the run was stopped before the request was sent', async () => {
	prepareRun('r1');
	store.markSent.mockResolvedValue(false);
	generateReply.mockImplementation(async ({ onSend }: ReplyRequest) =>
		(await onSend()) ? DONE : { status: 'canceled' }
	);
	await start();

	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(store.markSent).toHaveBeenCalledExactlyOnceWith({ runId: 'r1', resultId: 'r1-0' });
	expect(store.saveOutcome).not.toHaveBeenCalled();
});

it('sends nothing more when the run ended before a reply was saved', async () => {
	prepareRun('r1');
	store.saveOutcome.mockResolvedValue(false);
	await start();

	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(generateReply).toHaveBeenCalledOnce();
});

it("fails when a reply can't be saved", async () => {
	prepareRun('r1');
	store.saveOutcome.mockRejectedValue(new Error('connection lost'));
	await start();

	await vi.waitFor(() => expect(store.finishRun).toHaveBeenCalled());
	expect(generateReply).toHaveBeenCalledOnce();
	expect(store.finishRun).toHaveBeenCalledWith(
		'r1',
		expect.objectContaining({ status: 'failed', errorCause: 'not_saved' })
	);
});

it("tries again after 5 seconds when the run can't be ended", async () => {
	vi.useFakeTimers();
	prepareRun('r1', { results: 1 });
	store.finishRun.mockRejectedValueOnce(new Error('connection lost'));
	await start();

	await vi.advanceTimersByTimeAsync(4_999);
	expect(store.finishRun).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(1);
	expect(store.finishRun).toHaveBeenCalledTimes(2);
	expect(store.finishRun).toHaveBeenLastCalledWith('r1', { status: 'completed' });
});

it('sends nothing when the start is refused', async () => {
	const refusal = { status: 'active', activeRun: null };
	store.createRun.mockResolvedValue(refusal);

	expect(await start()).toEqual(refusal);
	expect(store.startNextResult).not.toHaveBeenCalled();
	expect(generateReply).not.toHaveBeenCalled();
});

it('cancels only the run of the deleted project', async () => {
	prepareRun('r1', { projectId: 'p1' });
	prepareRun('r2', { projectId: 'p2' });
	generateReply.mockImplementation(waitForAbort);
	await start();
	await start();
	await vi.waitFor(() => expect(generateReply).toHaveBeenCalledTimes(2));
	cancelRunsOf('p1');

	expect(signals().map(({ aborted }) => aborted)).toEqual([true, false]);
	cancelRunsOf('p2');
});
