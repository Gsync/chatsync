import { beforeEach, expect, it, vi } from 'vitest';
import { fitJudge, type JudgeFit } from './judgeFit';

const { getLmStudioContext, getOllamaMaxContext } = vi.hoisted(() => ({
	getLmStudioContext: vi.fn(),
	getOllamaMaxContext: vi.fn()
}));
vi.mock('$lib/server/services/models/contextSize', () => ({
	getLmStudioContext,
	getOllamaMaxContext
}));

function fit(judgeModelId: string, promptTokens: number, fixedTokens = 0): Promise<JudgeFit> {
	return fitJudge({
		prompt: 'x'.repeat(promptTokens * 3.5),
		promptWithoutTurns: 'x'.repeat(fixedTokens * 3.5),
		judgeModelId,
		limits: { local: 32_000, cloud: 100_000 },
		signal: new AbortController().signal
	});
}

beforeEach(() => {
	getOllamaMaxContext.mockReset().mockResolvedValue(null);
	getLmStudioContext.mockReset().mockResolvedValue(null);
});

it('refuses a chat over the local limit without looking up the model', async () => {
	expect(await fit('ollama:gemma3', 31_000)).toEqual({
		ok: false,
		message:
			'This chat needs about 35k tokens, over the 32k limit for local judges. Choose a cloud judge or start a new chat.'
	});
	expect(getOllamaMaxContext).not.toHaveBeenCalled();
});

it('refuses a chat over the cloud limit', async () => {
	expect(await fit('google:gemini', 90_000)).toEqual({
		ok: false,
		message:
			'This chat needs about 106k tokens, over the 100k limit for cloud judges. Start a new chat.'
	});
});

it('refuses a chat that an Ollama model cannot hold', async () => {
	getOllamaMaxContext.mockResolvedValue(8_192);
	expect(await fit('ollama:gemma3', 8_000)).toEqual({
		ok: false,
		message:
			'gemma3 can hold 8k tokens, but this chat needs about 12k. Choose another judge or start a new chat.'
	});
});

it('advises a shorter system prompt when that alone is over the limit', async () => {
	expect(await fit('ollama:gemma3', 31_000, 30_000)).toMatchObject({
		message: expect.stringMatching(
			/judges\. Shorten the system prompt in a new chat, or raise the limit in Settings\. You can also choose a cloud judge\.$/
		)
	});
	getOllamaMaxContext.mockResolvedValue(8_192);
	expect(await fit('ollama:gemma3', 8_000, 7_000)).toMatchObject({
		message: expect.stringMatching(
			/Choose another judge or shorten the system prompt in a new chat\.$/
		)
	});
});

it.each([
	[16_384, 16_384],
	[131_072, 32_000],
	[null, 32_000]
])('with an Ollama maximum of %s, uses a context of %i', async (maximum, contextSize) => {
	getOllamaMaxContext.mockResolvedValue(maximum);
	expect(await fit('ollama:gemma3:4b', 1_000)).toEqual({
		ok: true,
		contextSize,
		maxOutputTokens: 4_000,
		contextUnknown: false
	});
	expect(getOllamaMaxContext.mock.lastCall![0]).toBe('gemma3:4b');
});

it('gives a cloud judge room to think', async () => {
	expect(await fit('google:gemini', 1_000)).toEqual({
		ok: true,
		contextSize: 100_000,
		maxOutputTokens: 16_000,
		contextUnknown: false
	});
	expect(getOllamaMaxContext).not.toHaveBeenCalled();
});

it('refuses a chat that is too long for the context loaded in LM Studio', async () => {
	getLmStudioContext.mockResolvedValue(4_096);
	expect(await fit('lmstudio:qwen/qwen3', 8_000)).toEqual({
		ok: false,
		message:
			'This model is loaded with 4k tokens, but this chat needs about 12k. Reload it in LM Studio with a larger context.'
	});
	expect(getLmStudioContext.mock.lastCall![0]).toBe('qwen/qwen3');
});

it('asks for a context that will be enough after reloading', async () => {
	getLmStudioContext.mockResolvedValue(4_096);
	expect(await fit('lmstudio:qwen3', 3_000)).toMatchObject({
		message: expect.stringContaining('needs about 7k')
	});
	getLmStudioContext.mockResolvedValue(7_000);
	expect(await fit('lmstudio:qwen3', 3_000)).toMatchObject({ ok: true });
});

it.each([
	[8_192, { contextSize: 8_192, contextUnknown: false }],
	[131_072, { contextSize: 32_000, contextUnknown: false }],
	[null, { contextSize: 32_000, contextUnknown: true }]
])('with %s tokens loaded in LM Studio, allows a chat that fits', async (loaded, expected) => {
	getLmStudioContext.mockResolvedValue(loaded);
	expect(await fit('lmstudio:qwen3', 1_000)).toEqual({
		ok: true,
		maxOutputTokens: 4_000,
		...expected
	});
});
