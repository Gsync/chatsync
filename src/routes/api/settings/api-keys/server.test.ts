import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@sveltejs/kit', () => ({
	json: (data: unknown, init?: ResponseInit) =>
		new Response(JSON.stringify(data), {
			status: init?.status ?? 200,
			headers: new Headers(init?.headers as HeadersInit)
		})
}));

vi.mock('$lib/server/services/apiKeys', () => ({
	listUserApiKeys: vi.fn(),
	upsertApiKey: vi.fn()
}));

vi.mock('$lib/services/models/registry', () => ({
	registry: {
		getKeyBasedProviders: vi.fn()
	}
}));

import { GET, POST } from './+server';
import { listUserApiKeys, upsertApiKey } from '$lib/server/services/apiKeys';
import { registry } from '$lib/services/models/registry';

const USER = { id: 'user-1' };

function makeEvent(overrides: Record<string, unknown> = {}) {
	return {
		request: new Request('http://localhost/api/settings/api-keys'),
		locals: { user: USER },
		...overrides
	} as never;
}

function makeJsonRequest(body: unknown): Request {
	return new Request('http://localhost/api/settings/api-keys', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: body === null ? 'bad' : JSON.stringify(body)
	});
}

beforeEach(() => {
	vi.restoreAllMocks();
});

describe('GET /api/settings/api-keys', () => {
	it('returns list of keys without decrypted values', async () => {
		const keys = [{ id: 'k1', provider: 'deepseek', last4: '1234', createdAt: '2024-01-01' }];
		vi.mocked(listUserApiKeys).mockResolvedValue(keys as never);

		const response = await GET(makeEvent());
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(keys);
		expect(body.data[0]).not.toHaveProperty('encryptedKey');
	});
});

describe('POST /api/settings/api-keys', () => {
	it('returns 400 for invalid JSON body', async () => {
		const request = new Request('http://localhost/api/settings/api-keys', {
			method: 'POST',
			body: 'not json'
		});
		const response = await POST(makeEvent({ request, fetch: vi.fn() }));
		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error.message).toContain('Invalid JSON');
	});

	it('returns 400 when provider is missing', async () => {
		const response = await POST(
			makeEvent({ request: makeJsonRequest({ apiKey: 'sk-test' }), fetch: vi.fn() })
		);
		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error.message).toContain('Missing provider or apiKey');
	});

	it('returns 400 when apiKey is missing', async () => {
		const response = await POST(
			makeEvent({ request: makeJsonRequest({ provider: 'deepseek' }), fetch: vi.fn() })
		);
		expect(response.status).toBe(400);
	});

	it('returns 400 for unknown provider', async () => {
		vi.mocked(registry.getKeyBasedProviders).mockReturnValue([]);
		const response = await POST(
			makeEvent({
				request: makeJsonRequest({ provider: 'unknown', apiKey: 'sk-test' }),
				fetch: vi.fn()
			})
		);
		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error.message).toContain('Unknown or non-key-based provider');
	});

	it('saves key and returns result with verified flag', async () => {
		const mockProvider = {
			type: 'deepseek',
			fetchModels: vi.fn().mockResolvedValue([])
		};
		vi.mocked(registry.getKeyBasedProviders).mockReturnValue([mockProvider] as never);

		const row = { id: 'k1', provider: 'deepseek', last4: 'test', createdAt: '2024-01-01' };
		vi.mocked(upsertApiKey).mockResolvedValue(row as never);

		const response = await POST(
			makeEvent({
				request: makeJsonRequest({ provider: 'deepseek', apiKey: 'sk-test' }),
				fetch: vi.fn()
			})
		);
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data.verified).toBe(true);
		expect(body.data.provider).toBe('deepseek');
	});

	it('saves key with verified=false when fetchModels throws', async () => {
		const mockProvider = {
			type: 'deepseek',
			fetchModels: vi.fn().mockRejectedValue(new Error('invalid key'))
		};
		vi.mocked(registry.getKeyBasedProviders).mockReturnValue([mockProvider] as never);

		const row = { id: 'k1', provider: 'deepseek', last4: 'test', createdAt: '2024-01-01' };
		vi.mocked(upsertApiKey).mockResolvedValue(row as never);

		const response = await POST(
			makeEvent({
				request: makeJsonRequest({ provider: 'deepseek', apiKey: 'sk-bad' }),
				fetch: vi.fn()
			})
		);
		const body = await response.json();
		expect(body.data.verified).toBe(false);
	});
});
