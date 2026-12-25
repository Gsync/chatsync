import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvaluationWithScores } from '$lib/types/database';
import { ApiClientError } from '$lib/utils/apiClient';
import { DEFAULT_EVAL_LIMITS } from '$lib/utils/evaluationLimit';
import {
	cancelEvaluation,
	clearEvaluations,
	evaluateChat,
	getContextNote,
	getConversationJudgeModelId,
	getEvalLimits,
	getEvaluationError,
	getLatestRun,
	isDrawerOpen,
	isEvaluating,
	openDrawer,
	setConversationJudge,
	setEvalLimits,
	setLatestRun
} from './evaluation.svelte';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock('$lib/utils/apiClient', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/apiClient')>()),
	safeRequestJson: request
}));

const CHAT = { conversationId: 'c1', messageId: 'm2', judgeModelId: 'ollama:judge' };

function run(id: string): EvaluationWithScores {
	return { id, messageId: 'm2', scores: [] } as unknown as EvaluationWithScores;
}

function failure(message: string, isAbortError = false, details?: unknown) {
	return { ok: false, error: new ApiClientError(message, { status: 0, isAbortError, details }) };
}

beforeEach(() => {
	vi.resetAllMocks();
	clearEvaluations();
});

it('keeps a successful run as the latest run', async () => {
	request.mockResolvedValue({ ok: true, data: run('e1') });

	expect(await evaluateChat(CHAT)).toEqual({ ok: true });

	expect(getLatestRun()?.id).toBe('e1');
	expect(isEvaluating()).toBe(false);
	const [url, init] = request.mock.lastCall!;
	expect(url).toBe('/api/conversations/c1/messages/m2/evaluate');
	expect(JSON.parse(init.body)).toEqual({ judgeModelId: 'ollama:judge' });
});

it('keeps the earlier run and shows the error when a run fails', async () => {
	setLatestRun(run('e1'));
	request.mockResolvedValue(failure('Judge failed'));

	expect(await evaluateChat(CHAT)).toEqual({ ok: false, error: 'Judge failed' });

	expect(getLatestRun()?.id).toBe('e1');
	expect(getEvaluationError()).toBe('Judge failed');
	expect(isEvaluating()).toBe(false);
});

it('clears the error when the next run starts', async () => {
	request.mockResolvedValueOnce(failure('Judge failed'));
	await evaluateChat(CHAT);
	const pending = Promise.withResolvers<unknown>();
	request.mockReturnValue(pending.promise);

	const next = evaluateChat(CHAT);

	expect(getEvaluationError()).toBeNull();
	pending.resolve({ ok: true, data: run('e1') });
	await next;
});

it('sets no error when a run is cancelled', async () => {
	const pending = Promise.withResolvers<unknown>();
	request.mockReturnValue(pending.promise);
	const cancelled = evaluateChat(CHAT);

	cancelEvaluation();

	expect(request.mock.lastCall![1].signal.aborted).toBe(true);
	expect(isEvaluating()).toBe(false);
	pending.resolve(failure('Request aborted', true));
	expect((await cancelled).ok).toBe(false);
	expect(getEvaluationError()).toBeNull();
});

it('sends no request while another run is in progress', async () => {
	const pending = Promise.withResolvers<unknown>();
	request.mockReturnValue(pending.promise);
	const first = evaluateChat(CHAT);

	expect((await evaluateChat(CHAT)).ok).toBe(false);

	expect(request).toHaveBeenCalledOnce();
	expect(isEvaluating()).toBe(true);
	pending.resolve({ ok: true, data: run('e1') });
	await first;
});

it('ignores a cancelled run that finishes during the next one', async () => {
	const first = Promise.withResolvers<unknown>();
	const second = Promise.withResolvers<unknown>();
	request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
	const cancelled = evaluateChat(CHAT);
	cancelEvaluation();
	const next = evaluateChat(CHAT);

	first.resolve({ ok: true, data: run('late') });
	await cancelled;

	expect(getLatestRun()).toBeNull();
	expect(isEvaluating()).toBe(true);
	second.resolve({ ok: true, data: run('e2') });
	await next;
	expect(getLatestRun()?.id).toBe('e2');
});

it('ignores a result that arrives after the chat was cleared', async () => {
	const pending = Promise.withResolvers<unknown>();
	request.mockReturnValue(pending.promise);
	openDrawer();
	const late = evaluateChat(CHAT);

	clearEvaluations();

	expect(isEvaluating()).toBe(false);
	expect(isDrawerOpen()).toBe(false);
	pending.resolve({ ok: true, data: run('late') });
	await late;
	expect(getLatestRun()).toBeNull();
	expect(getEvaluationError()).toBeNull();
});

it('ignores the result when the chat is switched while the judge is being saved', async () => {
	const saveJudge = Promise.withResolvers<unknown>();
	const evaluation = Promise.withResolvers<unknown>();
	request.mockImplementation((_url: string, init: RequestInit) =>
		init.method === 'PATCH' ? saveJudge.promise : evaluation.promise
	);
	const saving = setConversationJudge('c1', CHAT.judgeModelId);
	const evaluating = evaluateChat(CHAT);
	expect(request).toHaveBeenCalledTimes(2);

	clearEvaluations();
	saveJudge.resolve({ ok: true, data: undefined });
	evaluation.resolve({ ok: true, data: run('late') });
	await Promise.all([saving, evaluating]);

	expect(getLatestRun()).toBeNull();
	expect(getConversationJudgeModelId()).toBeNull();
});

it("keeps the user's limits when the chat changes", () => {
	expect(getEvalLimits()).toEqual(DEFAULT_EVAL_LIMITS);

	setEvalLimits({ local: 16_000, cloud: 50_000 });
	clearEvaluations();

	expect(getEvalLimits()).toEqual({ local: 16_000, cloud: 50_000 });
	setEvalLimits(DEFAULT_EVAL_LIMITS);
});

describe('LM Studio context note', () => {
	const NOTE =
		"ChatSync couldn't check this model's context size. Make sure it's loaded in LM Studio with enough context for this chat.";
	const unknownContext = { judgeContextUnknown: true };

	it.each([
		['success', { ok: true, data: { ...run('e1'), ...unknownContext } }],
		['failure', failure('Judge failed', false, unknownContext)]
	])('is shown after a %s, and cleared by the next run', async (_, response) => {
		request.mockResolvedValueOnce(response);
		await evaluateChat(CHAT);
		expect(getContextNote()).toBe(NOTE);

		const pending = Promise.withResolvers<unknown>();
		request.mockReturnValue(pending.promise);
		const next = evaluateChat(CHAT);
		expect(getContextNote()).toBeNull();
		pending.resolve({ ok: true, data: run('e2') });
		await next;
		expect(getContextNote()).toBeNull();
	});

	it('is cleared with the chat', async () => {
		request.mockResolvedValue({ ok: true, data: { ...run('e1'), ...unknownContext } });
		await evaluateChat(CHAT);
		clearEvaluations();
		expect(getContextNote()).toBeNull();
	});

	it('is not shown when the context was checked', async () => {
		request.mockResolvedValue(failure('Judge failed'));
		await evaluateChat(CHAT);
		expect(getContextNote()).toBeNull();
	});
});
