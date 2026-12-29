import { afterEach, expect, it, vi } from 'vitest';
import { generateReply } from './reply';

vi.mock('$env/dynamic/private', () => ({
	env: { OLLAMA_BASE_URL: 'http://ollama.test', LMSTUDIO_BASE_URL: 'http://lmstudio.test' }
}));
vi.mock('$lib/server/services/apiKeys', () => ({ getDecryptedKey: async () => 'key' }));

const MINUTE = 60_000;
const REPLY_ENDPOINT = /\/api\/chat$|\/responses$|:streamGenerateContent/;

type Body = ReadableStreamDefaultController<Uint8Array>;
type Answer = (signal: AbortSignal) => Response | Promise<Response>;

const requests: Record<string, unknown>[] = [];

function stubFetch(answer: Answer): void {
	vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
		if (!REPLY_ENDPOINT.test(String(input).split('?')[0])) return Response.json({ models: [] });
		requests.push(JSON.parse(init!.body as string));
		return answer(init!.signal!);
	});
}

// Like the real fetch, the body fails when the request is aborted.
function openBody(signal: AbortSignal, start: (body: Body) => void): Response {
	const stream = new ReadableStream<Uint8Array>({
		start(body) {
			signal.addEventListener('abort', () => body.error(signal.reason));
			start(body);
		}
	});
	return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
}

function send(body: Body, text: string): void {
	body.enqueue(new TextEncoder().encode(text));
}

function sendAll(chunks: string[]): Answer {
	return (signal) =>
		openBody(signal, (body) => {
			chunks.forEach((chunk) => send(body, chunk));
			body.close();
		});
}

const ollamaPart = (content: string, end: object = { done: false }) =>
	JSON.stringify({ model: 'a', message: { role: 'assistant', content }, ...end }) + '\n';
const event = (data: object) => `data: ${JSON.stringify(data)}\n\n`;

const RESPONSE_START = [
	event({ type: 'response.created', response: { id: 'r', created_at: 1, model: 'loaded' } }),
	event({
		type: 'response.output_item.added',
		output_index: 0,
		item: { type: 'message', id: 'm' }
	}),
	event({ type: 'response.output_text.delta', item_id: 'm', delta: 'Half a' })
];

function generate(modelId: string, options: Partial<Parameters<typeof generateReply>[0]> = {}) {
	return generateReply({
		userId: 'u',
		modelId,
		modelName: 'Model A',
		systemPrompt: 'Review',
		userMessage: 'Check Priya',
		temperature: null,
		signal: new AbortController().signal,
		onSend: async () => true,
		...options
	});
}

afterEach(() => {
	requests.length = 0;
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('returns a finished reply', async () => {
	const end = { done: true, done_reason: 'stop', prompt_eval_count: 12, eval_count: 3 };
	stubFetch(sendAll([ollamaPart('Good '), ollamaPart('fit'), ollamaPart('', end)]));
	const outcome = await generate('ollama:a');
	expect(outcome).toMatchObject({
		status: 'done',
		reply: 'Good fit',
		finishReason: 'stop',
		inputTokens: 12,
		outputTokens: 3,
		reportedModelId: null,
		isTemperatureIgnored: false
	});
	if (outcome.status !== 'done') throw new Error('The reply is not finished');
	expect(outcome.ttftMs).not.toBeNull();
	expect(outcome.ttftMs!).toBeLessThanOrEqual(outcome.totalLatencyMs);
	expect(requests).toHaveLength(1);
	expect(requests[0]).toMatchObject({ truncate: false });
	expect(requests[0].messages).toEqual([
		{ role: 'system', content: 'Review' },
		{ role: 'user', content: 'Check Priya' }
	]);
});

it('keeps tokens empty when none are reported', async () => {
	stubFetch(sendAll([ollamaPart('Good', { done: true, done_reason: 'stop' })]));
	expect(await generate('ollama:a')).toMatchObject({
		status: 'done',
		inputTokens: null,
		outputTokens: null
	});
});

it('sends no system message without a system prompt', async () => {
	stubFetch(sendAll([ollamaPart('Good', { done: true, done_reason: 'stop' })]));
	await generate('ollama:a', { systemPrompt: '' });
	expect(requests[0].messages).toEqual([{ role: 'user', content: 'Check Priya' }]);
});

it('sends a request with a refused key only once', async () => {
	stubFetch(() => Response.json({ error: { message: 'No' } }, { status: 401 }));
	expect(await generate('lmstudio:a')).toMatchObject({ status: 'error', cause: 'key' });
	expect(requests).toHaveLength(1);
});

it('keeps the text of a partly blocked reply', async () => {
	const end = event({
		type: 'response.incomplete',
		response: {
			incomplete_details: { reason: 'content_filter' },
			usage: { input_tokens: 5, output_tokens: 2 }
		}
	});
	stubFetch(sendAll([...RESPONSE_START, end]));
	expect(await generate('lmstudio:a')).toMatchObject({
		status: 'done',
		finishReason: 'content-filter',
		reply: 'Half a',
		reportedModelId: 'loaded'
	});
});

it('recognizes a prompt that Gemini blocked before replying', async () => {
	const blocked = { promptFeedback: { blockReason: 'SAFETY' }, modelVersion: 'gemini-x-001' };
	stubFetch(sendAll([event(blocked)]));
	expect(await generate('google:gemini-x')).toMatchObject({
		status: 'done',
		finishReason: 'content-filter',
		reply: '',
		reportedModelId: 'gemini-x-001'
	});
});

it('reports a reply that was cut off without an error', async () => {
	stubFetch(sendAll(RESPONSE_START));
	const outcome = await generate('lmstudio:a');
	expect(outcome).toMatchObject({ status: 'error', cause: 'other' });
	expect(outcome).not.toHaveProperty('reply');
});

it('reports a reply that failed inside the stream', async () => {
	const failed = event({
		type: 'response.failed',
		response: { error: { code: 'rate_limit_exceeded', message: 'Slow down' } }
	});
	stubFetch(sendAll([...RESPONSE_START, failed]));
	expect(await generate('lmstudio:a')).toMatchObject({ status: 'error', cause: 'rate_limit' });
});

it('notes that the model ignored the temperature', async () => {
	const end = event({
		type: 'response.completed',
		response: { usage: { input_tokens: 5, output_tokens: 2 } }
	});
	stubFetch(sendAll([...RESPONSE_START, end]));
	expect(await generate('openai:o3-mini', { temperature: 1 })).toMatchObject({
		status: 'done',
		isTemperatureIgnored: true
	});
});

it('reports a server that sent nothing for 5 minutes', async () => {
	stubFetch(() => {
		const cause = Object.assign(new Error('x'), { code: 'UND_ERR_HEADERS_TIMEOUT' });
		throw new TypeError('fetch failed', { cause });
	});
	expect(await generate('ollama:a')).toMatchObject({
		status: 'error',
		cause: 'slow',
		message: expect.stringContaining('sent nothing for 5 minutes')
	});
});

it('ends a reply that is not finished after 10 minutes', async () => {
	vi.useFakeTimers();
	stubFetch((signal) =>
		openBody(signal, (body) => {
			const timer = setInterval(() => send(body, ollamaPart('more ')), MINUTE);
			signal.addEventListener('abort', () => clearInterval(timer));
		})
	);
	const pending = generate('ollama:a');
	await vi.advanceTimersByTimeAsync(10 * MINUTE);
	expect(await pending).toMatchObject({
		status: 'error',
		cause: 'slow',
		message: expect.stringContaining("wasn't finished after 10 minutes")
	});
});

it('keeps no text when the user stops', async () => {
	const user = new AbortController();
	stubFetch((signal) =>
		openBody(signal, (body) => {
			send(body, ollamaPart('Half a'));
			setTimeout(() => user.abort(), 10);
		})
	);
	expect(await generate('ollama:a', { signal: user.signal })).toEqual({ status: 'canceled' });
});

it('sends nothing when the run was stopped while the model was set up', async () => {
	stubFetch(sendAll([ollamaPart('Good', { done: true, done_reason: 'stop' })]));
	expect(await generate('ollama:a', { onSend: async () => false })).toEqual({ status: 'canceled' });
	expect(requests).toHaveLength(0);
});

it('records no sent time when the model could not be set up', async () => {
	vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }));
	const onSend = vi.fn();
	const outcome = await generate('ollama:a', { onSend });
	expect(outcome).toMatchObject({ status: 'error', cause: 'unreachable' });
	expect(onSend).not.toHaveBeenCalled();
});
