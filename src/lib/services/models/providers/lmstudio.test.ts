import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { LmStudioProvider } from './lmstudio';

let provider: LmStudioProvider;

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
	provider = new LmStudioProvider();
});

describe('LmStudioProvider', () => {
	it('isAvailable returns true when LMSTUDIO_BASE_URL is set', () => {
		mockEnv.LMSTUDIO_BASE_URL = 'http://localhost:1234';
		expect(provider.isAvailable()).toBe(true);
	});

	it('isAvailable returns false when LMSTUDIO_BASE_URL is unset', () => {
		expect(provider.isAvailable()).toBe(false);
	});

	it('fetchModels returns [] when not available', async () => {
		const result = await provider.fetchModels(vi.fn());
		expect(result).toEqual([]);
	});

	it('fetchModels maps response to ModelOption array', async () => {
		mockEnv.LMSTUDIO_BASE_URL = 'http://localhost:1234';
		const mockFetch = vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify({ data: [{ id: 'model-a' }, { id: 'model-b' }] }))
			);
		const result = await provider.fetchModels(mockFetch);
		expect(result).toEqual([
			{ id: 'lmstudio:model-a', name: 'model-a', provider: 'lmstudio' },
			{ id: 'lmstudio:model-b', name: 'model-b', provider: 'lmstudio' }
		]);
		expect(mockFetch).toHaveBeenCalledWith('http://localhost:1234/v1/models');
	});

	it('fetchModels throws on non-ok response', async () => {
		mockEnv.LMSTUDIO_BASE_URL = 'http://localhost:1234';
		const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 500 }));
		await expect(provider.fetchModels(mockFetch)).rejects.toThrow(
			'Failed to fetch LM Studio models'
		);
	});
});
