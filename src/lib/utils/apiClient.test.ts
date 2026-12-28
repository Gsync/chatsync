import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiClientError, requestJson, safeRequestJson, formatErrorForUi } from './apiClient';

function mockFetchResponse(
	body: unknown,
	opts: { status?: number; headers?: Record<string, string>; contentType?: string } = {}
): void {
	const { status = 200, headers = {}, contentType = 'application/json' } = opts;
	const responseHeaders = new Headers({ 'content-type': contentType, ...headers });
	const response = new Response(JSON.stringify(body), { status, headers: responseHeaders });
	vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
}

function mockFetchText(text: string, status: number): void {
	const response = new Response(text, {
		status,
		headers: new Headers({ 'content-type': 'text/plain' })
	});
	vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
}

beforeEach(() => {
	vi.restoreAllMocks();
});

describe('ApiClientError', () => {
	it('sets all fields from options', () => {
		const err = new ApiClientError('fail', {
			status: 422,
			code: 'BAD_REQUEST',
			requestId: 'req-1',
			details: { field: 'name' },
			isNetworkError: true,
			isAbortError: false
		});
		expect(err.message).toBe('fail');
		expect(err.status).toBe(422);
		expect(err.code).toBe('BAD_REQUEST');
		expect(err.requestId).toBe('req-1');
		expect(err.details).toEqual({ field: 'name' });
		expect(err.isNetworkError).toBe(true);
		expect(err.isAbortError).toBe(false);
		expect(err.name).toBe('ApiClientError');
	});

	it('defaults network/abort flags to false', () => {
		const err = new ApiClientError('fail', { status: 500 });
		expect(err.isNetworkError).toBe(false);
		expect(err.isAbortError).toBe(false);
	});
});

describe('requestJson', () => {
	it('returns data from a successful envelope response', async () => {
		mockFetchResponse({ ok: true, data: { id: 1 }, requestId: 'req-1' });
		const result = await requestJson<{ id: number }>('/api/test');
		expect(result).toEqual({ data: { id: 1 }, requestId: 'req-1' });
	});

	it('returns raw data when response is not an envelope', async () => {
		mockFetchResponse({ id: 42 });
		const result = await requestJson<{ id: number }>('/api/test');
		expect(result.data).toEqual({ id: 42 });
	});

	it('extracts x-request-id from response headers', async () => {
		mockFetchResponse({ name: 'test' }, { headers: { 'x-request-id': 'hdr-id' } });
		const result = await requestJson<{ name: string }>('/api/test');
		expect(result.requestId).toBe('hdr-id');
	});

	it('throws ApiClientError on ok:false envelope (2xx status)', async () => {
		mockFetchResponse({
			ok: false,
			error: { code: 'BAD_REQUEST', message: 'Invalid input', requestId: 'r1' }
		});
		await expect(requestJson('/api/test')).rejects.toMatchObject({
			name: 'ApiClientError',
			message: 'Invalid input',
			code: 'BAD_REQUEST'
		});
	});

	it('throws ApiClientError on non-2xx with envelope', async () => {
		mockFetchResponse(
			{ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
			{ status: 404 }
		);
		try {
			await requestJson('/api/test');
			expect.unreachable('should have thrown');
		} catch (e) {
			expect(e).toBeInstanceOf(ApiClientError);
			const err = e as ApiClientError;
			expect(err.status).toBe(404);
			expect(err.code).toBe('NOT_FOUND');
		}
	});

	it('throws ApiClientError with body text on non-JSON error response', async () => {
		mockFetchText('Server Error', 500);
		await expect(requestJson('/api/test')).rejects.toThrow('Server Error');
	});

	it.each([
		['malformed JSON', '{"ok":true,', 'application/json'],
		['a non-JSON body', '<html></html>', 'text/html']
	])('throws ApiClientError on a 200 with %s', async (_, body, contentType) => {
		const headers = { 'content-type': contentType, 'x-request-id': 'req-1' };
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers })));
		await expect(requestJson('/api/test')).rejects.toMatchObject({
			name: 'ApiClientError',
			status: 200,
			requestId: 'req-1'
		});
	});

	it('succeeds with no data on an empty 204', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
		const result = await requestJson<void>('/api/test');
		expect(result.data).toBeUndefined();
	});

	it('throws ApiClientError with isNetworkError on fetch failure', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
		try {
			await requestJson('/api/test');
			expect.unreachable('should have thrown');
		} catch (e) {
			const err = e as ApiClientError;
			expect(err.isNetworkError).toBe(true);
			expect(err.isAbortError).toBe(false);
			expect(err.status).toBe(0);
		}
	});

	it('throws ApiClientError with isAbortError on abort', async () => {
		const abortErr = new DOMException('The operation was aborted', 'AbortError');
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr));
		try {
			await requestJson('/api/test');
			expect.unreachable('should have thrown');
		} catch (e) {
			const err = e as ApiClientError;
			expect(err.isAbortError).toBe(true);
			expect(err.isNetworkError).toBe(false);
		}
	});
});

describe('safeRequestJson', () => {
	it('returns ok:true with data on success', async () => {
		mockFetchResponse({ ok: true, data: 'hello' });
		const result = await safeRequestJson<string>('/api/test');
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.data).toBe('hello');
	});

	it('returns ok:false with ApiClientError on failure', async () => {
		mockFetchText('Bad', 500);
		const result = await safeRequestJson('/api/test');
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toBeInstanceOf(ApiClientError);
			expect(result.error.status).toBe(500);
		}
	});

	it('wraps unexpected errors as ApiClientError', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue('random string'));
		const result = await safeRequestJson('/api/test');
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toBeInstanceOf(ApiClientError);
			expect(result.error.status).toBe(0);
		}
	});
});

describe('formatErrorForUi', () => {
	it('formats ApiClientError with requestId', () => {
		const err = new ApiClientError('Something broke', { status: 500, requestId: 'req-99' });
		expect(formatErrorForUi(err)).toBe('Something broke (requestId: req-99)');
	});

	it('formats ApiClientError without requestId', () => {
		const err = new ApiClientError('Oops', { status: 400 });
		expect(formatErrorForUi(err)).toBe('Oops');
	});

	it('formats regular Error', () => {
		expect(formatErrorForUi(new Error('basic error'))).toBe('basic error');
	});

	it('formats non-error values', () => {
		expect(formatErrorForUi('string error')).toBe('string error');
		expect(formatErrorForUi(42)).toBe('42');
	});
});
