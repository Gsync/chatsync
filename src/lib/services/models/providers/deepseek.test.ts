import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { DeepseekProvider } from './deepseek';

let provider: DeepseekProvider;

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
	provider = new DeepseekProvider();
});

describe('DeepseekProvider', () => {
	describe('isAvailable', () => {
		it('returns true with userApiKey', () => {
			expect(provider.isAvailable('user-key')).toBe(true);
		});

		it('returns true with env key', () => {
			mockEnv.DEEPSEEK_API_KEY = 'env-key';
			expect(provider.isAvailable()).toBe(true);
		});

		it('returns true with both keys', () => {
			mockEnv.DEEPSEEK_API_KEY = 'env-key';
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
		const mockFetch = vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-coder' }] }))
			);
		const result = await provider.fetchModels(mockFetch, 'my-key');
		expect(result).toEqual([
			{ id: 'deepseek:deepseek-chat', name: 'deepseek-chat', provider: 'deepseek' },
			{ id: 'deepseek:deepseek-coder', name: 'deepseek-coder', provider: 'deepseek' }
		]);
		expect(mockFetch).toHaveBeenCalledWith('https://api.deepseek.com/models', {
			headers: { Authorization: 'Bearer my-key' }
		});
	});

	it('fetchModels throws on non-ok response', async () => {
		const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 401 }));
		await expect(provider.fetchModels(mockFetch, 'bad-key')).rejects.toThrow(
			'Failed to fetch Deepseek models'
		);
	});
});
