export type ApiErrorCode =
	| 'BAD_REQUEST'
	| 'UNAUTHORIZED'
	| 'FORBIDDEN'
	| 'NOT_FOUND'
	| 'CONFLICT'
	| 'RATE_LIMITED'
	| 'UPSTREAM'
	| 'INTERNAL';

export interface ApiError {
	code: ApiErrorCode;
	message: string;
	requestId?: string;
	details?: unknown;
}

export type ApiOk<T> = {
	ok: true;
	data: T;
	requestId?: string;
};

export type ApiFail = {
	ok: false;
	error: ApiError;
	requestId?: string;
};

export type ApiResponse<T> = ApiOk<T> | ApiFail;
