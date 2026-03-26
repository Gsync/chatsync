import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { OpenaiProvider } from './openai';

let provider: OpenaiProvider;

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
	provider = new OpenaiProvider();
});

describe('OpenaiProvider', () => {
	describe('isAvailable', () => {
		it('returns true with userApiKey', () => {
			expect(provider.isAvailable('user-key')).toBe(true);
		});

		it('returns true with env key', () => {
			mockEnv.OPENAI_API_KEY = 'env-key';
			expect(provider.isAvailable()).toBe(true);
		});

		it('returns true with both keys', () => {
			mockEnv.OPENAI_API_KEY = 'env-key';
			expect(provider.isAvailable('user-key')).toBe(true);
		});

		it('returns false with neither key', () => {
			expect(provider.isAvailable()).toBe(false);
		});
	});

	it('fetchModels returns [] without any key', async () => {
		const result = await provider.fetchModels(vi.fn());
		expect(result).toEqual([]);
	});

	it('fetchModels sends Authorization header and maps response', async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					data: [
						{ id: 'gpt-4o' },
						{ id: 'gpt-4o-mini' },
						{ id: 'o1-preview' },
						{ id: 'o3-mini' },
						{ id: 'chatgpt-4o-latest' }
					]
				})
			)
		);
		const result = await provider.fetchModels(mockFetch, 'my-key');
		expect(result).toEqual([
			{ id: 'openai:gpt-4o', name: 'gpt-4o', provider: 'openai' },
			{ id: 'openai:gpt-4o-mini', name: 'gpt-4o-mini', provider: 'openai' },
			{ id: 'openai:o1-preview', name: 'o1-preview', provider: 'openai' },
			{ id: 'openai:o3-mini', name: 'o3-mini', provider: 'openai' },
			{ id: 'openai:chatgpt-4o-latest', name: 'chatgpt-4o-latest', provider: 'openai' }
		]);
		expect(mockFetch).toHaveBeenCalledWith('https://api.openai.com/v1/models', {
			headers: { Authorization: 'Bearer my-key' }
		});
	});

	it('fetchModels filters out non-chat models', async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					data: [
						{ id: 'gpt-4o' },
						{ id: 'dall-e-3' },
						{ id: 'whisper-1' },
						{ id: 'tts-1' },
						{ id: 'text-embedding-3-small' },
						{ id: 'o1-mini' }
					]
				})
			)
		);
		const result = await provider.fetchModels(mockFetch, 'my-key');
		expect(result).toEqual([
			{ id: 'openai:gpt-4o', name: 'gpt-4o', provider: 'openai' },
			{ id: 'openai:o1-mini', name: 'o1-mini', provider: 'openai' }
		]);
	});

	it('fetchModels throws on non-ok response', async () => {
		const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 401 }));
		await expect(provider.fetchModels(mockFetch, 'bad-key')).rejects.toThrow(
			'Failed to fetch OpenAI models'
		);
	});
});
