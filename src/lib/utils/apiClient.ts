import type { ApiResponse, ApiError } from '$lib/types/api';

export class ApiClientError extends Error {
	status: number;
	code?: string;
	requestId?: string;
	details?: unknown;
	isNetworkError: boolean;
	isAbortError: boolean;

	constructor(
		message: string,
		opts: {
			status: number;
			code?: string;
			requestId?: string;
			details?: unknown;
			isNetworkError?: boolean;
			isAbortError?: boolean;
		}
	) {
		super(message);
		this.name = 'ApiClientError';
		this.status = opts.status;
		this.code = opts.code;
		this.requestId = opts.requestId;
		this.details = opts.details;
		this.isNetworkError = opts.isNetworkError ?? false;
		this.isAbortError = opts.isAbortError ?? false;
	}
}

function isApiResponse<T>(value: unknown): value is ApiResponse<T> {
	return (
		!!value &&
		typeof value === 'object' &&
		'ok' in value &&
		typeof (value as { ok?: unknown }).ok === 'boolean'
	);
}

function normalizeApiError(error: ApiError | { message?: unknown; error?: unknown } | unknown): {
	message: string;
	code?: string;
	requestId?: string;
	details?: unknown;
} {
	if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
		const e = error as ApiError;
		return { message: e.message, code: e.code, requestId: e.requestId, details: e.details };
	}
	if (error && typeof error === 'object' && 'error' in error) {
		const nested = (error as { error?: unknown }).error;
		return normalizeApiError(nested);
	}
	if (error && typeof error === 'object' && 'message' in error) {
		const msg = (error as { message?: unknown }).message;
		return { message: typeof msg === 'string' ? msg : 'Request failed' };
	}
	return { message: 'Request failed' };
}

async function readBodyTextSafe(response: Response): Promise<string> {
	try {
		return await response.text();
	} catch {
		return '';
	}
}

export async function requestJson<T>(
	input: RequestInfo | URL,
	init?: RequestInit
): Promise<{ data: T; requestId?: string }> {
	let response: Response;

	try {
		response = await fetch(input, init);
	} catch (e) {
		const isAbort = e instanceof Error && e.name === 'AbortError';
		throw new ApiClientError(isAbort ? 'Request aborted' : 'Network error', {
			status: 0,
			isNetworkError: !isAbort,
			isAbortError: isAbort
		});
	}

	const requestId = response.headers.get('x-request-id') ?? undefined;

	let parsed: unknown;
	const contentType = response.headers.get('content-type') ?? '';
	if (contentType.includes('application/json')) {
		try {
			parsed = await response.json();
		} catch {
			parsed = undefined;
		}
	}

	if (response.status === 401) {
		if (typeof window !== 'undefined') {
			window.location.href = '/login';
		}
		throw new ApiClientError('Not authenticated', { status: 401, requestId });
	}

	if (response.ok) {
		if (isApiResponse<T>(parsed)) {
			if (parsed.ok) return { data: parsed.data, requestId: parsed.requestId ?? requestId };
			const normalized = normalizeApiError(parsed.error);
			throw new ApiClientError(normalized.message, {
				status: response.status,
				code: normalized.code,
				requestId: normalized.requestId ?? requestId,
				details: normalized.details
			});
		}
		if (parsed === undefined && response.status !== 204) {
			throw new ApiClientError("The server's response could not be read", {
				status: response.status,
				requestId
			});
		}
		return { data: parsed as T, requestId };
	}

	if (isApiResponse<T>(parsed) && !parsed.ok) {
		const normalized = normalizeApiError(parsed.error);
		throw new ApiClientError(normalized.message, {
			status: response.status,
			code: normalized.code,
			requestId: normalized.requestId ?? requestId,
			details: normalized.details
		});
	}

	const text = await readBodyTextSafe(response);
	throw new ApiClientError(text || response.statusText || 'Request failed', {
		status: response.status,
		requestId
	});
}

export type ApiResult<T> =
	| { ok: true; data: T; requestId?: string }
	| { ok: false; error: ApiClientError };

export async function safeRequestJson<T>(
	input: RequestInfo | URL,
	init?: RequestInit
): Promise<ApiResult<T>> {
	try {
		const result = await requestJson<T>(input, init);
		return { ok: true, data: result.data, requestId: result.requestId };
	} catch (e) {
		if (e instanceof ApiClientError) return { ok: false, error: e };
		return {
			ok: false,
			error: new ApiClientError('Request failed', { status: 0 })
		};
	}
}

export function formatErrorForUi(error: unknown): string {
	if (error instanceof ApiClientError) {
		const base = error.message || 'Request failed';
		return error.requestId ? `${base} (requestId: ${error.requestId})` : base;
	}
	if (error instanceof Error) return error.message;
	return String(error);
}
