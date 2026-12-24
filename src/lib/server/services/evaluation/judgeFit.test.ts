import { beforeEach, expect, it, vi } from 'vitest';
import { fitJudge, type JudgeFit } from './judgeFit';

const { getOllamaMaxContext } = vi.hoisted(() => ({ getOllamaMaxContext: vi.fn() }));
vi.mock('$lib/server/services/models/contextSize', () => ({ getOllamaMaxContext }));

function fit(judgeModelId: string, promptTokens: number): Promise<JudgeFit> {
	return fitJudge({
		prompt: 'x'.repeat(promptTokens * 3.5),
		judgeModelId,
		limits: { local: 32_000, cloud: 100_000 },
		signal: new AbortController().signal
	});
}

beforeEach(() => {
	getOllamaMaxContext.mockReset().mockResolvedValue(null);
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

it.each([
	[16_384, 16_384],
	[131_072, 32_000],
	[null, 32_000]
])('with an Ollama maximum of %s, uses a context of %i', async (maximum, contextSize) => {
	getOllamaMaxContext.mockResolvedValue(maximum);
	expect(await fit('ollama:gemma3:4b', 1_000)).toEqual({
		ok: true,
		contextSize,
		maxOutputTokens: 4_000
	});
	expect(getOllamaMaxContext.mock.lastCall![0]).toBe('gemma3:4b');
});

it('gives a cloud judge room to think', async () => {
	expect(await fit('google:gemini', 1_000)).toEqual({
		ok: true,
		contextSize: 100_000,
		maxOutputTokens: 16_000
	});
	expect(getOllamaMaxContext).not.toHaveBeenCalled();
});
