import { setImmediate } from 'node:timers/promises';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from './+server';

const mocks = vi.hoisted(() => ({
	generateObject: vi.fn(),
	generateText: vi.fn(),
	addEvaluation: vi.fn(),
	getConversation: vi.fn(),
	getEvalLimits: vi.fn(),
	getLmStudioContext: vi.fn(),
	getUserRubric: vi.fn(),
	resolveModel: vi.fn()
}));

vi.mock('ai', () => ({
	generateObject: mocks.generateObject,
	generateText: mocks.generateText
}));
vi.mock('$lib/server/services/models/resolveModel', () => ({ resolveModel: mocks.resolveModel }));
vi.mock('$lib/server/services/models/contextSize', () => ({
	getLmStudioContext: mocks.getLmStudioContext,
	getOllamaMaxContext: async () => null
}));
vi.mock('$lib/server/services/conversation', () => ({
	getConversation: mocks.getConversation
}));
vi.mock('$lib/server/services/evaluation', () => ({
	getEvalLimits: mocks.getEvalLimits,
	getUserRubric: mocks.getUserRubric,
	addEvaluation: mocks.addEvaluation
}));

const rubric = [
	{ name: 'Correctness', description: 'Right.', weight: 2, mustPass: true },
	{ name: 'Clarity', description: 'Clear.', weight: 1, mustPass: false }
];

function scored(responseRef: string, correctness: number, clarity: number) {
	return {
		responseRef,
		criteria: [
			{ criterion: 'Correctness', justification: '', score: correctness },
			{ criterion: 'Clarity', justification: '', score: clarity }
		],
		summary: ''
	};
}

const verdict = { evaluations: [scored('A', 2, 5), scored('B', 4, 4)], verdict: 'B is right.' };
const [scoredA, scoredB] = verdict.evaluations;

// The SDK validates the judge's output against the schema, so the mock does too.
function judgeReturns(raw: unknown): void {
	mocks.generateObject.mockImplementation(async ({ schema }) => ({ object: schema.parse(raw) }));
}

function reply(id: string, model: string, text: string) {
	return {
		id,
		modelId: model.toLowerCase(),
		modelName: model,
		content: [{ type: 'text', text }]
	};
}

function savedTurn(id: string, request: string, assistantResponses: ReturnType<typeof reply>[]) {
	return { id, content: [{ type: 'text', text: request }], assistantResponses };
}

function judgePrompt(): string {
	return mocks.generateObject.mock.lastCall![0].prompt;
}

function longChat(characters: number) {
	const replies = [reply('a', 'First', 'x'.repeat(characters)), reply('b', 'Second', 'Two')];
	return { messages: [savedTurn('m', 'Hi', replies)] };
}

function evaluate(signal?: AbortSignal, judgeModelId = 'ollama:judge') {
	const request = new Request('http://localhost/api/conversations/c/messages/m/evaluate', {
		method: 'POST',
		headers: { 'x-request-id': 'test-id' },
		body: JSON.stringify({ judgeModelId }),
		signal
	});
	return POST({
		request,
		params: { id: 'c', messageId: 'm' },
		locals: { user: { id: 'u' } }
	} as never);
}

beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(Math, 'random').mockReturnValue(0.999);
	mocks.getConversation.mockResolvedValue({
		messages: [savedTurn('m', 'Hi', [reply('a', 'First', 'One'), reply('b', 'Second', 'Two')])]
	});
	mocks.getEvalLimits.mockResolvedValue({ local: 8_000, cloud: 100_000 });
	mocks.getUserRubric.mockResolvedValue(rubric);
	mocks.resolveModel.mockResolvedValue({
		ok: true,
		provider: 'ollama',
		modelName: 'judge',
		model: 'judge'
	});
	mocks.addEvaluation.mockResolvedValue({ id: 'saved', scores: [] });
});

it.each(['disconnect', 'abort'] as const)(
	'stops evaluation on %s without retrying or saving',
	async (action) => {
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
	}
);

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
	else judgeReturns(verdict);
	mocks.generateText.mockResolvedValue({ text: JSON.stringify(verdict) });

	const response = await evaluate();
	expect(await response.json()).toEqual({
		ok: true,
		requestId: 'test-id',
		data: { id: 'saved', scores: [] }
	});
	expect(mocks.generateText).toHaveBeenCalledTimes(fallback ? 1 : 0);
	expect(mocks.addEvaluation).toHaveBeenCalledOnce();
	expect(mocks.addEvaluation.mock.lastCall![0].result).toEqual(verdict);
});

it('disables thinking for the judge model', async () => {
	judgeReturns(verdict);
	await evaluate();
	expect(mocks.resolveModel.mock.lastCall![2].think).toBe(false);
});

it('hides model identities from the judge', async () => {
	judgeReturns(verdict);
	await evaluate();
	expect(judgePrompt()).toContain('Turn 1\nUser: Hi\nResponse A: One\nResponse B: Two');
	expect(judgePrompt()).not.toMatch(/first|second/i);
});

it('evaluates every turn up to the message and none after it', async () => {
	judgeReturns(verdict);
	mocks.getConversation.mockResolvedValue({
		messages: [
			savedTurn('m1', 'Q1', [reply('a1', 'First', 'One'), reply('b1', 'Second', 'Two')]),
			savedTurn('m', 'Q2', [reply('a2', 'First', 'Three'), reply('b2', 'Second', 'Four')]),
			savedTurn('m3', 'Q3', [reply('a3', 'First', 'Five'), reply('b3', 'Second', 'Six')])
		]
	});
	await evaluate();
	expect(judgePrompt()).toContain(
		'Turn 1\nUser: Q1\nResponse A: One\nResponse B: Two\n\n' +
			'Turn 2\nUser: Q2\nResponse A: Three\nResponse B: Four\n\n## Rubric'
	);
	expect(judgePrompt()).not.toMatch(/Turn 3|Q3|Five|Six/);
});

it('scores an empty reply', async () => {
	judgeReturns(verdict);
	mocks.getConversation.mockResolvedValue({
		messages: [savedTurn('m', 'Hi', [reply('a', 'First', 'One'), reply('b', 'Second', ' ')])]
	});
	const response = await evaluate();
	expect(await response.json()).toMatchObject({ ok: true });
	expect(judgePrompt()).toContain('Response B: [empty reply]');
});

it('needs two models with one reply each in the last turn', async () => {
	mocks.getConversation.mockResolvedValue({
		messages: [
			savedTurn('m', 'Hi', [
				reply('a', 'First', 'One'),
				reply('b', 'Second', 'Two'),
				reply('c', 'Second', 'Two again')
			])
		]
	});
	const response = await evaluate();
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({
		ok: false,
		error: { code: 'BAD_REQUEST', message: 'Evaluation requires at least 2 pane responses' }
	});
	expect(mocks.resolveModel).not.toHaveBeenCalled();
});

it('saves the right response for each letter after shuffling', async () => {
	vi.spyOn(Math, 'random').mockReturnValue(0);
	judgeReturns(verdict);
	const response = await evaluate();
	await response.json();
	expect(judgePrompt()).toContain('Response A: Two\nResponse B: One');
	expect(mocks.addEvaluation.mock.lastCall![0]).toMatchObject({
		messageId: 'm',
		conversationId: 'c',
		judge: { modelId: 'ollama:judge', provider: 'ollama', name: 'judge' },
		rubric,
		ranking: [
			{ responseRef: 'A', rank: 2, assistantResponseId: 'b', overall: 2, cappedBy: 'Correctness' },
			{ responseRef: 'B', rank: 1, assistantResponseId: 'a', overall: 4, cappedBy: null }
		],
		panes: [
			{ ref: 'A', response: { id: 'b', modelId: 'second' } },
			{ ref: 'B', response: { id: 'a', modelId: 'first' } }
		]
	});
});

it("returns 404 when the message isn't in the conversation", async () => {
	mocks.getConversation.mockResolvedValue({
		messages: [savedTurn('other', 'Hi', [reply('a', 'First', 'One'), reply('b', 'Second', 'Two')])]
	});
	const response = await evaluate();
	expect(response.status).toBe(404);
	expect(await response.json()).toMatchObject({
		ok: false,
		error: { code: 'NOT_FOUND', message: 'Message not found' }
	});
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
		error: {
			code: 'UPSTREAM',
			message: expect.stringContaining('took too long'),
			requestId: 'test-id'
		}
	});
	expect(mocks.generateText).not.toHaveBeenCalled();
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it('names the model that produced each scored response', async () => {
	judgeReturns(verdict);
	mocks.addEvaluation.mockResolvedValue({ id: 'saved', scores: [{ assistantResponseId: 'b' }] });
	const response = await evaluate();
	expect((await response.json()).data.scores[0].assistantResponse).toEqual({
		modelId: 'second',
		modelName: 'Second'
	});
});

it('returns an upstream error envelope when both judge outputs fail', async () => {
	mocks.generateObject.mockRejectedValue(new Error('Invalid object'));
	mocks.generateText.mockResolvedValue({ text: 'invalid' });
	const response = await evaluate();
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		ok: false,
		error: { code: 'UPSTREAM', requestId: 'test-id' }
	});
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

const [correctness, clarity] = scoredB.criteria;

it.each([
	['missing criterion', [scoredA, { ...scoredB, criteria: [correctness] }]],
	['repeated criterion', [scoredA, { ...scoredB, criteria: [correctness, clarity, clarity] }]],
	['missing model', [scoredA]]
])('tries once more after a %s', async (_, evaluations) => {
	judgeReturns({ ...verdict, evaluations });
	mocks.generateText.mockResolvedValue({ text: JSON.stringify(verdict) });
	const response = await evaluate();
	expect(await response.json()).toMatchObject({ ok: true });
	expect(mocks.generateText).toHaveBeenCalledOnce();
	expect(mocks.addEvaluation.mock.lastCall![0].result).toEqual(verdict);
});

it('saves nothing when both attempts are incomplete', async () => {
	const incomplete = { ...verdict, evaluations: [scoredA] };
	judgeReturns(incomplete);
	mocks.generateText.mockResolvedValue({ text: JSON.stringify(incomplete) });
	const response = await evaluate();
	expect(await response.json()).toMatchObject({
		ok: false,
		error: {
			code: 'UPSTREAM',
			message: expect.stringContaining("couldn't produce a valid evaluation"),
			requestId: 'test-id'
		}
	});
	expect(mocks.generateText).toHaveBeenCalledOnce();
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it('refuses a chat over the local limit before calling a local judge', async () => {
	mocks.getConversation.mockResolvedValue(longChat(120_000));
	const response = await evaluate();
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({
		ok: false,
		error: {
			code: 'BAD_REQUEST',
			message: expect.stringContaining('over the 8k limit for local judges')
		}
	});
	expect(mocks.resolveModel).not.toHaveBeenCalled();
	expect(mocks.generateObject).not.toHaveBeenCalled();
});

it("checks the user's own local limit", async () => {
	judgeReturns(verdict);
	mocks.getEvalLimits.mockResolvedValue({ local: 48_000, cloud: 100_000 });
	mocks.getConversation.mockResolvedValue(longChat(120_000));
	const response = await evaluate();
	expect(await response.json()).toMatchObject({ ok: true });
	expect(mocks.getEvalLimits).toHaveBeenCalledWith('u');
	expect(mocks.resolveModel.mock.lastCall![2].contextSize).toBe(48_000);
});

it('evaluates a chat over the local limit with a cloud judge', async () => {
	mocks.getConversation.mockResolvedValue(longChat(120_000));
	judgeReturns(verdict);
	const response = await evaluate(undefined, 'google:gemini');
	expect(await response.json()).toMatchObject({ ok: true });
	expect(mocks.resolveModel.mock.lastCall![2].contextSize).toBe(100_000);
});

it('counts a long rubric towards the limit', async () => {
	mocks.getUserRubric.mockResolvedValue([{ name: 'Tone', description: 'x'.repeat(120_000) }]);
	const response = await evaluate();
	expect(response.status).toBe(400);
	expect(mocks.resolveModel).not.toHaveBeenCalled();
});

it('refuses a saved rubric with duplicate names', async () => {
	mocks.getUserRubric.mockResolvedValue([
		{ name: 'tone', description: '', weight: 1, mustPass: false },
		{ name: 'Tone ', description: '', weight: 1, mustPass: false }
	]);
	const response = await evaluate();
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({
		ok: false,
		error: {
			code: 'BAD_REQUEST',
			message: 'Your rubric has two criteria named "Tone". Rename one in Settings.'
		}
	});
	expect(mocks.resolveModel).not.toHaveBeenCalled();
});

it("caps both attempts' replies and sets the judge's context size", async () => {
	mocks.generateObject.mockRejectedValue(new Error('Invalid object'));
	mocks.generateText.mockResolvedValue({ text: JSON.stringify(verdict) });
	await (await evaluate()).json();
	expect(mocks.resolveModel.mock.lastCall![2].contextSize).toBe(8_000);
	expect(mocks.generateObject.mock.lastCall![0].maxOutputTokens).toBe(4_000);
	expect(mocks.generateText.mock.lastCall![0].maxOutputTokens).toBe(4_000);
});

it.each([
	['first', 0],
	['fallback', 1]
])('reports a chat that is too long for the judge (%s attempt)', async (attempt, fallbackCalls) => {
	const tooLong = new Error('the prompt is longer than the context length');
	mocks.generateObject.mockRejectedValue(
		attempt === 'first' ? tooLong : new Error('Invalid object')
	);
	mocks.generateText.mockRejectedValue(tooLong);
	const response = await evaluate();
	expect(await response.json()).toMatchObject({
		ok: false,
		error: {
			code: 'UPSTREAM',
			message: 'This chat is too long for this judge',
			requestId: 'test-id'
		}
	});
	expect(mocks.generateText).toHaveBeenCalledTimes(fallbackCalls);
	expect(mocks.addEvaluation).not.toHaveBeenCalled();
});

it('logs a failed save that looks like a too-long error, without its text', async () => {
	const failedSave = Object.assign(
		new Error('Failed query, params: Turn 1 explains the maximum context length'),
		{ code: '23503' }
	);
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	judgeReturns(verdict);
	mocks.addEvaluation.mockRejectedValue(failedSave);
	const response = await evaluate();
	expect(await response.json()).toMatchObject({ ok: false });
	expect(log.mock.calls).toEqual([['[test-id] Evaluation failed: Error code=23503']]);
	log.mockRestore();
});

it('refuses a chat that is too long for the context loaded in LM Studio', async () => {
	mocks.getConversation.mockResolvedValue(longChat(7_000));
	mocks.getLmStudioContext.mockResolvedValue(4_096);
	const response = await evaluate(undefined, 'lmstudio:judge');
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({
		error: { message: expect.stringContaining('This model is loaded with 4k tokens') }
	});
	expect(mocks.generateObject).not.toHaveBeenCalled();
});

it.each([
	['unknown', null, true],
	['large enough', 32_768, undefined]
])('evaluates with LM Studio when its context is %s', async (_, loaded, contextUnknown) => {
	mocks.getLmStudioContext.mockResolvedValue(loaded);
	judgeReturns(verdict);
	const body = await (await evaluate(undefined, 'lmstudio:judge')).json();
	expect(body).toMatchObject({ ok: true, data: { id: 'saved' } });
	expect(body.data.judgeContextUnknown).toBe(contextUnknown);
});

it.each([
	['a rejected prompt', () => new Error('the prompt is longer than the context length')],
	['a timeout', () => new DOMException('Timed out', 'TimeoutError')],
	['an unusable reply', () => new Error('Invalid object')]
])('says the LM Studio context is unknown after %s', async (_, error) => {
	mocks.getLmStudioContext.mockResolvedValue(null);
	mocks.generateObject.mockRejectedValue(error());
	mocks.generateText.mockRejectedValue(error());
	const body = await (await evaluate(undefined, 'lmstudio:judge')).json();
	expect(body).toMatchObject({
		ok: false,
		error: { code: 'UPSTREAM', details: { judgeContextUnknown: true } }
	});
});
