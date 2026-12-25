// Messages, query parameters and request bodies can contain the chat, so they stay out of the log.
export function summarizeError(error: unknown): string {
	if (!error || typeof error !== 'object') return 'Unknown error';
	const { name, statusCode, code, cause, errors } = error as Record<string, unknown>;
	const summary = [
		typeof name === 'string' ? name : 'Unknown error',
		typeof statusCode === 'number' ? `status=${statusCode}` : null,
		typeof code === 'string' ? `code=${code}` : null
	]
		.filter(Boolean)
		.join(' ');
	const source = cause ?? (Array.isArray(errors) ? errors.at(-1) : undefined);
	return source ? `${summary} <- ${summarizeError(source)}` : summary;
}
