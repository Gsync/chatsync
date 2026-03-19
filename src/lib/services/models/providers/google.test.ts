import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { GoogleProvider } from './google';

let provider: GoogleProvider;

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
	provider = new GoogleProvider();
});

describe('GoogleProvider', () => {
	describe('isAvailable', () => {
		it('returns true with userApiKey', () => {
			expect(provider.isAvailable('user-key')).toBe(true);
		});

		it('returns true with env key', () => {
			mockEnv.GOOGLE_API_KEY = 'env-key';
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

	it('fetchModels passes API key as query param', async () => {
		const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ models: [] })));
		await provider.fetchModels(mockFetch, 'test-key');
		expect(mockFetch).toHaveBeenCalledWith(
			'https://generativelanguage.googleapis.com/v1beta/models?key=test-key'
		);
	});

	it('fetchModels filters only gemini models', async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					models: [
						{ name: 'models/gemini-pro' },
						{ name: 'models/text-bison-001' },
						{ name: 'models/gemini-1.5-flash' }
					]
				})
			)
		);
		const result = await provider.fetchModels(mockFetch, 'key');
		expect(result).toHaveLength(2);
		expect(result.every((m) => m.id.startsWith('google:gemini-'))).toBe(true);
	});

	it('fetchModels strips models/ prefix from id', async () => {
		const mockFetch = vi
			.fn()
			.mockResolvedValue(new Response(JSON.stringify({ models: [{ name: 'models/gemini-pro' }] })));
		const result = await provider.fetchModels(mockFetch, 'key');
		expect(result[0].id).toBe('google:gemini-pro');
	});

	it('fetchModels uses displayName when available, falls back to id', async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					models: [
						{ name: 'models/gemini-pro', displayName: 'Gemini Pro' },
						{ name: 'models/gemini-1.5-flash' }
					]
				})
			)
		);
		const result = await provider.fetchModels(mockFetch, 'key');
		expect(result[0].name).toBe('Gemini Pro');
		expect(result[1].name).toBe('gemini-1.5-flash');
	});

	it('fetchModels throws on non-ok response', async () => {
		const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 403 }));
		await expect(provider.fetchModels(mockFetch, 'key')).rejects.toThrow(
			'Failed to fetch Google Gemini models'
		);
	});
});
