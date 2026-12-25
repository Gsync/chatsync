const TOO_LONG_PATTERNS = [
	/longer than the context length/i,
	/greater than the context length/i,
	/exceeds the available context size/i,
	/maximum context length/i,
	/context_length_exceeded/i,
	/exceeds the maximum number of tokens/i
];

function describesTooLong(text: unknown): boolean {
	return typeof text === 'string' && TOO_LONG_PATTERNS.some((pattern) => pattern.test(text));
}

export function isPromptTooLongError(error: unknown): boolean {
	if (!error || typeof error !== 'object') return false;
	const { name, message, responseBody, cause, errors } = error as Record<string, unknown>;
	// Its cause quotes the judge's own reply, which may be about context windows.
	if (name === 'AI_NoObjectGeneratedError') return false;
	if (describesTooLong(message) || describesTooLong(responseBody)) return true;
	const lastError = Array.isArray(errors) ? errors.at(-1) : undefined;
	return isPromptTooLongError(cause) || isPromptTooLongError(lastError);
}
