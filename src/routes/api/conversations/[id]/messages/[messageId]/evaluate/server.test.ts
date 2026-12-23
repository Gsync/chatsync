import { setImmediate } from 'node:timers/promises';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from './+server';

const mocks = vi.hoisted(() => ({
	generateObject: vi.fn(),
	generateText: vi.fn(),
	addEvaluation: vi.fn(),
	resolveModel: vi.fn()
}));

vi.mock('ai', () => ({
	generateObject: mocks.generateObject,
	generateText: mocks.generateText
}));
vi.mock('$lib/server/services/models/resolveModel', () => ({ resolveModel: mocks.resolveModel }));
vi.mock('$lib/server/services/conversation', () => ({
	getConversation: async () => ({ messages: [] })
}));
vi.mock('$lib/server/services/evaluation', () => ({
	getUserRubric: async () => [],
	getMessageWithResponses: async () => ({
		responses: [
			{ id: 'a', modelId: 'first', modelName: 'First', content: 'One' },
			{ id: 'b', modelId: 'second', modelName: 'Second', content: 'Two' }
		]
	}),
	addEvaluation: mocks.addEvaluation
}));

const verdict = {
	evaluations: ['A', 'B'].map((responseRef) => ({
		responseRef, criteria: [], overall: 4, summary: ''
	})),
	ranking: [],
	verdict: 'Tie'
};

function evaluate(signal?: AbortSignal) {
	const request = new Request('http://localhost/api/conversations/c/messages/m/evaluate', {
		method: 'POST',
		headers: { 'x-request-id': 'test-id' },
		body: JSON.stringify({ judgeModelId: 'ollama:judge' }),
		signal
	});
	return POST({ request, params: { id: 'c', messageId: 'm' }, locals: { user: { id: 'u' } } } as never);
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.resolveModel.mockResolvedValue({
		ok: true, provider: 'ollama', modelName: 'judge', model: 'judge'
	});
	mocks.addEvaluation.mockResolvedValue({ id: 'saved', scores: [] });
});

it.each(['disconnect', 'abort'] as const)('stops evaluation on %s without retrying or saving', async (action) => {
	const client = new AbortController();
	const pending = Promise.withResolvers<never>();
	mocks.generateObject.mockReturnValue(pending.promise);
	const response = await evaluate(client.signal);
	const signal: AbortSignal = mocks.generateObject.mock.lastCall![0].abortSignal;
	expect(signal.aborted).toBe(false);
	expect(mocks.resolveModel.mock.lastCall![2].signal).toBe(signal);

	if (action === 'disconnect') await response.body!.cancel();
	else client.abort();
	expect(signal.aborted).toBe(true);
	pending.reject(signal.reason);
	if (action === 'abort') await response.body!.cancel();
	await setImmediate();
	expect(mocks.generateText).not.toHaveBeenCalled();
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it('discards a fallback result delivered after disconnect', async () => {
	const pending = Promise.withResolvers<{ text: string }>();
	mocks.generateObject.mockRejectedValue(new Error('Invalid object'));
	mocks.generateText.mockReturnValue(pending.promise);
	const response = await evaluate();
	await setImmediate();
	const signal: AbortSignal = mocks.generateText.mock.lastCall![0].abortSignal;
	expect(signal.aborted).toBe(false);
	await response.body!.cancel();
	expect(signal.aborted).toBe(true);
	pending.resolve({ text: JSON.stringify(verdict) });
	await setImmediate();
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it.each([false, true])('saves one valid evaluation (fallback %s)', async (fallback) => {
	if (fallback) mocks.generateObject.mockRejectedValue(new Error('Invalid object'));
	else mocks.generateObject.mockResolvedValue({ object: verdict });
	mocks.generateText.mockResolvedValue({ text: JSON.stringify(verdict) });

	const response = await evaluate();
	expect(await response.json()).toEqual({
		ok: true, requestId: 'test-id', data: { id: 'saved', scores: [] }
	});
	expect(mocks.generateText).toHaveBeenCalledTimes(fallback ? 1 : 0);
	expect(mocks.addEvaluation).toHaveBeenCalledOnce();
	expect(mocks.addEvaluation.mock.lastCall![6]).toEqual(verdict);
});

it('disables thinking for the judge model', async () => {
	mocks.generateObject.mockResolvedValue({ object: verdict });
	await evaluate();
	expect(mocks.resolveModel.mock.lastCall![2].think).toBe(false);
});

it('hides model identities from the judge', async () => {
	mocks.generateObject.mockResolvedValue({ object: verdict });
	await evaluate();
	const { prompt } = mocks.generateObject.mock.lastCall![0];
	expect(prompt).toContain('### Response A\nOne');
	expect(prompt).toContain('### Response B\nTwo');
	expect(prompt).not.toMatch(/first|second/i);
});

it('stops the whole evaluation after 3 minutes without retrying or saving', async () => {
	const deadline = new AbortController();
	const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
	const pending = Promise.withResolvers<never>();
	mocks.generateObject.mockReturnValue(pending.promise);
	const response = await evaluate();
	expect(timeout).toHaveBeenCalledWith(180_000);

	deadline.abort(new DOMException('Timed out', 'TimeoutError'));
	pending.reject(new Error('Object generation failed after 3 attempts'));
	expect(await response.json()).toMatchObject({
		ok: false,
		error: { code: 'UPSTREAM', message: expect.stringContaining('took too long'), requestId: 'test-id' }
	});
	expect(mocks.generateText).not.toHaveBeenCalled();
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it('names the model that produced each scored response', async () => {
	mocks.generateObject.mockResolvedValue({ object: verdict });
	mocks.addEvaluation.mockResolvedValue({ id: 'saved', scores: [{ assistantResponseId: 'b' }] });
	const response = await evaluate();
	expect((await response.json()).data.scores[0].assistantResponse).toEqual({ modelName: 'Second' });
});

it('returns an upstream error envelope when both judge outputs fail', async () => {
	mocks.generateObject.mockRejectedValue(new Error('Invalid object'));
	mocks.generateText.mockResolvedValue({ text: 'invalid' });
	const response = await evaluate();
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		ok: false, error: { code: 'UPSTREAM', requestId: 'test-id' }
	});
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it('rejects a judge result that does not score every response', async () => {
	mocks.generateObject.mockResolvedValue({
		object: { ...verdict, evaluations: verdict.evaluations.slice(0, 1) }
	});
	const response = await evaluate();
	expect(await response.json()).toMatchObject({
		ok: false, error: { code: 'UPSTREAM', requestId: 'test-id' }
	});
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});
