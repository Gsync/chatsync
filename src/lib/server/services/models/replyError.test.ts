import { streamText } from 'ai';
import { afterEach, expect, it, vi } from 'vitest';
import { describeReplyError } from './replyError';
import { resolveModel } from './resolveModel';

vi.mock('$env/dynamic/private', () => ({ env: { OLLAMA_BASE_URL: 'http://ollama.test' } }));
vi.mock('$lib/server/services/apiKeys', () => ({ getDecryptedKey: async () => null }));

afterEach(() => {
	vi.unstubAllGlobals();
});

it('explains a chat that Ollama refuses because it is too long', async () => {
	const chatBodies: Record<string, unknown>[] = [];
	vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
		if (!String(input).endsWith('/api/chat')) return Response.json({ models: [] });
		chatBodies.push(JSON.parse(init!.body as string));
		const error = 'the prompt is longer than the context length currently available to the model';
		return Response.json({ error }, { status: 400 });
	});
	const signal = new AbortController().signal;
	const resolved = await resolveModel('ollama:a', 'u', { requestId: 'r', signal, mustFit: true });
	if (!resolved.ok) throw new Error('The model was not resolved');

	const errors: unknown[] = [];
	const result = streamText({
		model: resolved.model,
		prompt: 'Hi',
		onError: ({ error }) => void errors.push(error)
	});
	await result.consumeStream();

	expect(chatBodies[0]).toMatchObject({ truncate: false, shift: false });
	expect(chatBodies[0].options ?? {}).not.toHaveProperty('num_ctx');
	expect(describeReplyError(errors[0], 0.3)).toBe(
		'This chat is too long for this model. Start a new chat. If this happens again, shorten the system prompt, the message or its values.'
	);
});

it.each([
	['an error', new Error('Rate limit reached'), 'Rate limit reached'],
	['text', 'Rate limit reached', 'Rate limit reached'],
	['an object from the provider', { message: 'Overloaded' }, '{"message":"Overloaded"}']
])("keeps the provider's words for %s", (_, error, expected) => {
	expect(describeReplyError(error, null)).toBe(expected);
});

it.each([
	['Rate limit reached', 'Rate limit reached.'],
	['Invalid temperature.', 'Invalid temperature.']
])('adds a hint to "%s" when a temperature is set', (message, sentence) => {
	expect(describeReplyError(new Error(message), 0)).toBe(
		`${sentence} This model may not accept this temperature. Start a new chat to change it.`
	);
});
