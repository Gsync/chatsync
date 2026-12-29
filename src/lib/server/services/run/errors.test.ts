import { expect, it } from 'vitest';
import { describeRunError, findCause } from './errors';

const api = (statusCode: number, message = 'No', responseBody = '') =>
	Object.assign(new Error(message), { statusCode, responseBody });
const network = (code: string) =>
	new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code }) });
const ollama = (status_code: number, message: string) =>
	new Error(message, { cause: Object.assign(new Error(message), { status_code }) });

it.each([
	[
		'too long, from Ollama',
		ollama(400, 'the prompt is longer than the context length'),
		'too_long'
	],
	[
		'too long, inside a stream',
		{ error: { code: 'context_length_exceeded', message: 'x' } },
		'too_long'
	],
	['content refused', api(400, 'Content Exists Risk'), 'refused'],
	['content flagged', api(403, 'Your input was flagged'), 'refused'],
	['a rejected key', api(401), 'key'],
	["Gemini's rejected key", api(400, 'API key not valid. Please pass a valid API key.'), 'key'],
	['no credit', api(402, 'Insufficient Balance'), 'credit'],
	["OpenAI's empty account", api(429, 'x', '{"error":{"code":"insufficient_quota"}}'), 'credit'],
	['a rate limit', api(429), 'rate_limit'],
	['a rate limit inside a stream', { code: 429, message: 'Slow down' }, 'rate_limit'],
	['no server', network('ECONNREFUSED'), 'unreachable'],
	['a dropped connection', network('UND_ERR_SOCKET'), 'unreachable'],
	['no answer for 5 minutes', network('UND_ERR_HEADERS_TIMEOUT'), 'slow'],
	['a stream that went silent', network('UND_ERR_BODY_TIMEOUT'), 'slow'],
	['an unknown model', ollama(404, "model 'x' not found"), 'model_missing'],
	['an unknown DeepSeek model', api(400, 'Model Not Exist'), 'model_missing'],
	['a busy provider', api(503, 'Overloaded'), 'other'],
	['a bad request', api(400, 'Bad request'), 'other']
])('recognizes %s', (_, error, cause) => {
	expect(findCause(error)).toBe(cause);
});

const NAMES = { providerName: 'DeepSeek', modelName: 'DeepSeek Chat', temperature: null };

it('names the model and provider', () => {
	const { message } = describeRunError(api(401), NAMES);
	expect(message).toBe(
		'DeepSeek rejected the API key. Check it in Settings, then start a new run.'
	);
});

it("keeps the provider's words when the cause is unclear", () => {
	expect(describeRunError({ message: 'Overloaded' }, NAMES)).toEqual({
		cause: 'other',
		message: 'DeepSeek returned an error: Overloaded'
	});
	const withTemperature = describeRunError(api(400, 'Bad request'), { ...NAMES, temperature: 1 });
	expect(withTemperature.message).toContain('may not accept this temperature');
});
