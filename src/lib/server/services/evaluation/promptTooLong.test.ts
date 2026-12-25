import { expect, it } from 'vitest';
import { isPromptTooLongError } from './promptTooLong';

const OLLAMA_MESSAGE =
	'the prompt is longer than the context length currently available to the model; shorten it';

function namedError(name: string, message: string, extra: object = {}): Error {
	return Object.assign(new Error(message), { name, ...extra });
}

function apiError(responseBody: string): Error {
	return namedError('AI_APICallError', 'Bad Request', { responseBody });
}

it.each([
	['an Ollama error', namedError('OllamaError', OLLAMA_MESSAGE)],
	[
		"Ollama's llama.cpp message",
		new Error(
			'request (3225 tokens) exceeds the available context size (2048 tokens), try increasing it'
		)
	],
	['an error caused by one', new Error('Failed', { cause: new Error(OLLAMA_MESSAGE) })],
	['the OpenAI code', apiError('{"error":{"code":"context_length_exceeded"}}')],
	['the DeepSeek message', apiError("This model's maximum context length is 65536 tokens")],
	[
		'the Gemini message',
		apiError(
			'The input token count (1200000) exceeds the maximum number of tokens allowed (1048576)'
		)
	],
	[
		'the LM Studio message',
		new Error(
			'The number of tokens in the initial prompt is greater than the context length (4096)'
		)
	],
	[
		'a retry error that ends with one',
		namedError('AI_RetryError', 'Failed after 2 attempts', {
			errors: [new Error('fetch failed'), apiError('context_length_exceeded')]
		})
	]
])('recognises %s', (_, error) => {
	expect(isPromptTooLongError(error)).toBe(true);
});

it.each([
	['a connection error', new Error('fetch failed')],
	['a rate limit', new Error('Rate limit reached: too many tokens per minute')],
	[
		"the judge's own text about context windows",
		namedError('AI_NoObjectGeneratedError', 'No object generated', {
			cause: new Error(`JSON parsing failed: Text: ${OLLAMA_MESSAGE}`)
		})
	],
	['a missing error', undefined]
])('ignores %s', (_, error) => {
	expect(isPromptTooLongError(error)).toBe(false);
});
