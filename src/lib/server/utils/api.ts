import { json } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import type { ApiError, ApiErrorCode, ApiResponse } from '$lib/types/api';

function safeRandomId(): string {
	try {
		if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
	} catch {
		// ignore
	}
	return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function getRequestId(event: Pick<RequestEvent, 'request'>): string {
	return event.request.headers.get('x-request-id') ?? safeRandomId();
}

export function apiOk<T>(
	data: T,
	init?: { status?: number; headers?: HeadersInit; requestId?: string }
): Response {
	const body: ApiResponse<T> = { ok: true, data, requestId: init?.requestId };
	return json(body, { status: init?.status ?? 200, headers: init?.headers });
}

export function apiFail(
	code: ApiErrorCode,
	message: string,
	init?: {
		status?: number;
		headers?: HeadersInit;
		requestId?: string;
		details?: unknown;
	}
): Response {
	const error: ApiError = {
		code,
		message,
		requestId: init?.requestId,
		details: init?.details
	};

	const body: ApiResponse<never> = { ok: false, error, requestId: init?.requestId };
	return json(body, { status: init?.status ?? 500, headers: init?.headers });
}
