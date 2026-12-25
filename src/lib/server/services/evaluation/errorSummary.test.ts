import { APICallError, RetryError } from 'ai';
import { DrizzleQueryError } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { summarizeError } from './errorSummary';

const CHAT = 'private chat text';

function refusal(): APICallError {
	return new APICallError({
		message: `maximum context length: ${CHAT}`,
		url: 'http://provider',
		requestBodyValues: { prompt: CHAT },
		responseBody: CHAT,
		statusCode: 400
	});
}

it('keeps the status of a provider refusal without the chat', () => {
	const summary = summarizeError(refusal());
	expect(summary).toBe('AI_APICallError status=400');
});

it('describes the last error of a retry', () => {
	const error = new RetryError({
		message: CHAT,
		reason: 'maxRetriesExceeded',
		errors: [new Error(CHAT), refusal()]
	});
	expect(summarizeError(error)).toBe('AI_RetryError <- AI_APICallError status=400');
});

it('keeps the database code of a failed save without its parameters', () => {
	const cause = Object.assign(new Error(CHAT), { code: '23503' });
	const summary = summarizeError(new DrizzleQueryError('insert', [CHAT], cause));
	expect(summary).toContain('code=23503');
	expect(summary).not.toContain(CHAT);
});

it('handles a thrown value that is not an error', () => {
	expect(summarizeError(CHAT)).toBe('Unknown error');
});
