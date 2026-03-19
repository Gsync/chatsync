import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { OpenRouterProvider } from './openrouter';

let provider: OpenRouterProvider;

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
	provider = new OpenRouterProvider();
});

describe('OpenRouterProvider', () => {
	describe('isAvailable', () => {
		it('returns true with userApiKey', () => {
			expect(provider.isAvailable('user-key')).toBe(true);
		});

		it('returns true with env key', () => {
			mockEnv.OPENROUTER_API_KEY = 'env-key';
			expect(provider.isAvailable()).toBe(true);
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
					data: [{ id: 'meta-llama/llama-3', name: 'Llama 3' }, { id: 'anthropic/claude-3-opus' }]
				})
			)
		);
		const result = await provider.fetchModels(mockFetch, 'my-key');
		expect(result).toEqual([
			{
				id: 'openrouter:meta-llama/llama-3',
				name: 'Llama 3',
				provider: 'openrouter',
				group: 'meta-llama'
			},
			{
				id: 'openrouter:anthropic/claude-3-opus',
				name: 'anthropic/claude-3-opus',
				provider: 'openrouter',
				group: 'anthropic'
			}
		]);
		expect(mockFetch).toHaveBeenCalledWith('https://openrouter.ai/api/v1/models', {
			headers: { Authorization: 'Bearer my-key' }
		});
	});

	it('fetchModels extracts vendor group from model id', async () => {
		const mockFetch = vi
			.fn()
			.mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'google/gemini-pro' }] })));
		const result = await provider.fetchModels(mockFetch, 'key');
		expect(result[0].group).toBe('google');
	});

	it('fetchModels throws on non-ok response', async () => {
		const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 500 }));
		await expect(provider.fetchModels(mockFetch, 'key')).rejects.toThrow(
			'Failed to fetch OpenRouter models'
		);
	});
});
