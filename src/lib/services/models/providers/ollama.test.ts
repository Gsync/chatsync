import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { OllamaProvider } from './ollama';

let provider: OllamaProvider;

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
	provider = new OllamaProvider();
});

describe('OllamaProvider', () => {
	it('isAvailable returns true when OLLAMA_BASE_URL is set', () => {
		mockEnv.OLLAMA_BASE_URL = 'http://localhost:11434';
		expect(provider.isAvailable()).toBe(true);
	});

	it('isAvailable returns false when OLLAMA_BASE_URL is unset', () => {
		expect(provider.isAvailable()).toBe(false);
	});

	it('fetchModels returns [] when not available', async () => {
		const result = await provider.fetchModels(vi.fn());
		expect(result).toEqual([]);
	});

	it('fetchModels maps response to ModelOption array', async () => {
		mockEnv.OLLAMA_BASE_URL = 'http://localhost:11434';
		const mockFetch = vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify({ models: [{ name: 'llama3' }, { name: 'codellama' }] }))
			);
		const result = await provider.fetchModels(mockFetch);
		expect(result).toEqual([
			{ id: 'ollama:llama3', name: 'llama3', provider: 'ollama' },
			{ id: 'ollama:codellama', name: 'codellama', provider: 'ollama' }
		]);
		expect(mockFetch).toHaveBeenCalledWith('http://localhost:11434/api/tags');
	});

	it('fetchModels throws on non-ok response', async () => {
		mockEnv.OLLAMA_BASE_URL = 'http://localhost:11434';
		const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 500 }));
		await expect(provider.fetchModels(mockFetch)).rejects.toThrow('Failed to fetch Ollama models');
	});
});
