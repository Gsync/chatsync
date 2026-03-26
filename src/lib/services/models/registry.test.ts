import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => {
	const env: Record<string, string | undefined> = {};
	return env;
});

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

beforeEach(() => {
	vi.restoreAllMocks();
	Object.keys(mockEnv).forEach((k) => delete mockEnv[k]);
});

describe('ModelProviderRegistry', () => {
	it('getAll returns 6 providers', async () => {
		const { registry } = await import('./registry');
		const all = registry.getAll();
		expect(all).toHaveLength(6);
		const types = all.map((p) => p.type);
		expect(types).toContain('ollama');
		expect(types).toContain('lmstudio');
		expect(types).toContain('deepseek');
		expect(types).toContain('google');
		expect(types).toContain('openai');
		expect(types).toContain('openrouter');
	});

	it('getKeyBasedProviders returns 4 key-based providers', async () => {
		const { registry } = await import('./registry');
		const keyBased = registry.getKeyBasedProviders();
		expect(keyBased).toHaveLength(4);
		const types = keyBased.map((p) => p.type);
		expect(types).toContain('deepseek');
		expect(types).toContain('google');
		expect(types).toContain('openai');
		expect(types).toContain('openrouter');
	});

	it('getAvailable with no env/keys returns empty', async () => {
		const { registry } = await import('./registry');
		const available = registry.getAvailable();
		expect(available).toEqual([]);
	});

	it('getAvailable with userKeys returns matching providers', async () => {
		const { registry } = await import('./registry');
		const keys = new Map([['deepseek' as const, 'key-1']]);
		const available = registry.getAvailable(keys);
		expect(available).toHaveLength(1);
		expect(available[0].type).toBe('deepseek');
	});

	it('register with duplicate type is idempotent', async () => {
		const { registry } = await import('./registry');
		const before = registry.getAll().length;
		const { OllamaProvider } = await import('./providers/ollama');
		registry.register(new OllamaProvider());
		expect(registry.getAll().length).toBe(before);
	});
});
