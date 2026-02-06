import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@sveltejs/kit', () => ({
	json: (data: unknown, init?: ResponseInit) =>
		new Response(JSON.stringify(data), {
			status: init?.status ?? 200,
			headers: new Headers(init?.headers as HeadersInit)
		})
}));

import { apiOk, apiFail, getRequestId } from './api';

beforeEach(() => {
	vi.restoreAllMocks();
});

describe('apiOk', () => {
	it('returns 200 with envelope', async () => {
		const response = apiOk({ id: 1 }, { requestId: 'req-1' });
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body).toEqual({ ok: true, data: { id: 1 }, requestId: 'req-1' });
	});

	it('supports custom status code', async () => {
		const response = apiOk('created', { status: 201 });
		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toBe('created');
	});

	it('defaults to 200 without init', async () => {
		const response = apiOk(null);
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body).toEqual({ ok: true, data: null, requestId: undefined });
	});
});

describe('apiFail', () => {
	it('returns 500 with error envelope by default', async () => {
		const response = apiFail('INTERNAL', 'Something went wrong');
		expect(response.status).toBe(500);
		const body = await response.json();
		expect(body.ok).toBe(false);
		expect(body.error.code).toBe('INTERNAL');
		expect(body.error.message).toBe('Something went wrong');
	});

	it('supports custom status and requestId', async () => {
		const response = apiFail('NOT_FOUND', 'Missing', {
			status: 404,
			requestId: 'req-2'
		});
		expect(response.status).toBe(404);
		const body = await response.json();
		expect(body.error.requestId).toBe('req-2');
		expect(body.requestId).toBe('req-2');
	});

	it('includes details when provided', async () => {
		const response = apiFail('BAD_REQUEST', 'Validation failed', {
			status: 422,
			details: { field: 'email', reason: 'invalid' }
		});
		const body = await response.json();
		expect(body.error.details).toEqual({ field: 'email', reason: 'invalid' });
	});
});

describe('getRequestId', () => {
	it('returns x-request-id from headers when present', () => {
		const event = {
			request: new Request('http://localhost', {
				headers: { 'x-request-id': 'client-id-123' }
			})
		};
		expect(getRequestId(event)).toBe('client-id-123');
	});

	it('generates an ID when header is missing', () => {
		const event = {
			request: new Request('http://localhost')
		};
		const id = getRequestId(event);
		expect(typeof id).toBe('string');
		expect(id.length).toBeGreaterThan(0);
	});
});
