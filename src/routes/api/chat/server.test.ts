import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$env/dynamic/private', () => ({
	env: {
		OLLAMA_BASE_URL: 'http://localhost:11434',
		LMSTUDIO_BASE_URL: 'http://localhost:1234',
		DEEPSEEK_API_KEY: 'sk-deep-test',
		OPENROUTER_API_KEY: 'sk-or-test',
		GOOGLE_API_KEY: 'goog-test'
	}
}));

vi.mock('$lib/server/services/apiKeys', () => ({
	getDecryptedKey: vi.fn().mockResolvedValue(null)
}));

vi.mock('@sveltejs/kit', () => ({
	json: (data: unknown, init?: ResponseInit) =>
		new Response(JSON.stringify(data), {
			status: init?.status ?? 200,
			headers: new Headers(init?.headers as HeadersInit)
		})
}));

vi.mock('ai', () => ({
	streamText: vi.fn(),
	convertToModelMessages: vi.fn().mockResolvedValue([])
}));

vi.mock('ai-sdk-ollama', () => ({
	createOllama: vi.fn(() => vi.fn(() => 'ollama-model'))
}));

vi.mock('@ai-sdk/deepseek', () => ({
	createDeepSeek: vi.fn(() => vi.fn(() => 'deepseek-model'))
}));

vi.mock('@openrouter/ai-sdk-provider', () => ({
	createOpenRouter: vi.fn(() => vi.fn(() => 'openrouter-model'))
}));

vi.mock('@ai-sdk/openai', () => ({
	createOpenAI: vi.fn(() => vi.fn(() => 'lmstudio-model'))
}));

vi.mock('@ai-sdk/google', () => ({
	createGoogleGenerativeAI: vi.fn(() => vi.fn(() => 'google-model'))
}));

import { POST } from './+server';
import { env } from '$env/dynamic/private';
import { streamText } from 'ai';
import { createOllama } from 'ai-sdk-ollama';
import { DEFAULT_SYSTEM_PROMPT } from '$lib/utils/chatSettings';

function makeRequest(body: unknown, headers?: Record<string, string>): Request {
	return new Request('http://localhost/api/chat', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', ...headers },
		body: body === null ? 'not-json' : JSON.stringify(body)
	});
}

function makeEvent(body: unknown, headers?: Record<string, string>) {
	return {
		request: makeRequest(body, headers),
		locals: { user: { id: 'user-1' } }
	} as never;
}

beforeEach(() => {
	vi.restoreAllMocks();

	// Reset env to defaults
	(env as Record<string, string>).OLLAMA_BASE_URL = 'http://localhost:11434';
	(env as Record<string, string>).LMSTUDIO_BASE_URL = 'http://localhost:1234';
	(env as Record<string, string>).DEEPSEEK_API_KEY = 'sk-deep-test';
	(env as Record<string, string>).OPENROUTER_API_KEY = 'sk-or-test';
	(env as Record<string, string>).GOOGLE_API_KEY = 'goog-test';
});

describe('POST /api/chat', () => {
	describe('input validation', () => {
		it('returns 400 for invalid JSON body', async () => {
			const request = new Request('http://localhost/api/chat', {
				method: 'POST',
				body: 'not json'
			});
			const response = await POST({
				request,
				locals: { user: { id: 'user-1' } }
			} as never);
			expect(response.status).toBe(400);
			const body = await response.json();
			expect(body.ok).toBe(false);
			expect(body.error.message).toContain('Invalid JSON');
		});

		it('returns 400 when modelId is missing', async () => {
			const response = await POST(makeEvent({ messages: [] }));
			expect(response.status).toBe(400);
			const body = await response.json();
			expect(body.error.message).toContain('Missing modelId');
		});

		it('returns 400 when messages is missing', async () => {
			const response = await POST(makeEvent({ modelId: 'ollama:llama3' }));
			expect(response.status).toBe(400);
			const body = await response.json();
			expect(body.error.message).toContain('Missing modelId or messages');
		});
	});

	describe('unknown provider', () => {
		it('returns 400 for unknown provider', async () => {
			const response = await POST(
				makeEvent({ modelId: 'unknown:model', messages: [{ role: 'user', content: 'hi' }] })
			);
			expect(response.status).toBe(400);
			const body = await response.json();
			expect(body.error.message).toContain('Unknown provider');
		});
	});

	describe('provider config errors', () => {
		it('returns 500 when Ollama is not configured', async () => {
			(env as Record<string, string>).OLLAMA_BASE_URL = '';
			const response = await POST(
				makeEvent({ modelId: 'ollama:llama3', messages: [{ role: 'user', content: 'hi' }] })
			);
			expect(response.status).toBe(500);
			const body = await response.json();
			expect(body.error.message).toContain('Ollama not configured');
		});

		it('returns 500 when LM Studio is not configured', async () => {
			(env as Record<string, string>).LMSTUDIO_BASE_URL = '';
			const response = await POST(
				makeEvent({
					modelId: 'lmstudio:model-x',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(500);
			const body = await response.json();
			expect(body.error.message).toContain('LM Studio not configured');
		});

		it('returns 500 when DeepSeek has no API key', async () => {
			(env as Record<string, string>).DEEPSEEK_API_KEY = '';
			const response = await POST(
				makeEvent({
					modelId: 'deepseek:chat',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(500);
			const body = await response.json();
			expect(body.error.message).toContain('DeepSeek not configured');
		});

		it('returns 500 when OpenRouter has no API key', async () => {
			(env as Record<string, string>).OPENROUTER_API_KEY = '';
			const response = await POST(
				makeEvent({
					modelId: 'openrouter:model',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(500);
			const body = await response.json();
			expect(body.error.message).toContain('OpenRouter not configured');
		});

		it('returns 500 when Google has no API key', async () => {
			(env as Record<string, string>).GOOGLE_API_KEY = '';
			const response = await POST(
				makeEvent({
					modelId: 'google:gemini-pro',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(500);
			const body = await response.json();
			expect(body.error.message).toContain('Google Gemini not configured');
		});
	});

	describe('Ollama reachability', () => {
		it('returns 503 when Ollama is unreachable', async () => {
			// Mock global fetch to simulate unreachable Ollama
			const originalFetch = globalThis.fetch;
			globalThis.fetch = vi.fn().mockRejectedValue(new Error('fetch failed'));
			try {
				const response = await POST(
					makeEvent({
						modelId: 'ollama:llama3',
						messages: [{ role: 'user', content: 'hi' }]
					})
				);
				expect(response.status).toBe(503);
				const body = await response.json();
				expect(body.error.message).toContain('Ollama is not running');
			} finally {
				globalThis.fetch = originalFetch;
			}
		});
	});

	describe('LM Studio reachability', () => {
		it('returns 503 when LM Studio is unreachable', async () => {
			const originalFetch = globalThis.fetch;
			globalThis.fetch = vi.fn().mockRejectedValue(new Error('fetch failed'));
			try {
				const response = await POST(
					makeEvent({
						modelId: 'lmstudio:model-x',
						messages: [{ role: 'user', content: 'hi' }]
					})
				);
				expect(response.status).toBe(503);
				const body = await response.json();
				expect(body.error.message).toContain('LM Studio is not running');
			} finally {
				globalThis.fetch = originalFetch;
			}
		});
	});

	describe('successful streaming', () => {
		it('calls streamText for deepseek provider and returns response', async () => {
			const mockResponse = new Response('stream', { status: 200 });
			mockResponse.headers.set('content-type', 'text/event-stream');

			vi.mocked(streamText).mockReturnValue({
				toUIMessageStreamResponse: vi.fn().mockReturnValue(mockResponse)
			} as never);

			const response = await POST(
				makeEvent({
					modelId: 'deepseek:chat',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(200);
			expect(streamText).toHaveBeenCalledOnce();
		});

		it('aborts the SDK and Ollama fetch if the client disconnects before the first token', async () => {
			const network = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
			const cancel = vi.fn();
			vi.mocked(streamText).mockReturnValueOnce({
				toUIMessageStreamResponse: () => new Response(new ReadableStream({ cancel }))
			} as never);

			const response = await POST(makeEvent({ modelId: 'ollama:local', messages: [] }));
			const sdkSignal = vi.mocked(streamText).mock.lastCall![0].abortSignal;
			const ollamaFetch = vi.mocked(createOllama).mock.lastCall![0]!.fetch!;
			const provider = new AbortController();
			await ollamaFetch('http://localhost:11434/api/chat', { signal: provider.signal });
			const networkSignal = network.mock.lastCall![1]?.signal;

			expect(sdkSignal?.aborted).toBe(false);
			expect(networkSignal?.aborted).toBe(false);
			await response.body!.cancel();
			expect(sdkSignal?.aborted).toBe(true);
			expect(networkSignal?.aborted).toBe(true);
			expect(cancel).toHaveBeenCalledOnce();
		});
	});
});

describe('system prompt', () => {
	const messages = [{ role: 'user', content: 'hi' }];

	beforeEach(() => {
		vi.mocked(streamText).mockReset();
		vi.mocked(streamText).mockReturnValue({
			toUIMessageStreamResponse: () => new Response('stream')
		} as never);
	});

	it.each([
		['the default when it is missing', undefined, DEFAULT_SYSTEM_PROMPT],
		['the text it was given', 'Reply only in French', 'Reply only in French'],
		['none when it is empty', ' \n', undefined]
	])('sends %s', async (_, systemPrompt, system) => {
		await POST(makeEvent({ modelId: 'deepseek:chat', messages, systemPrompt }));
		expect(vi.mocked(streamText).mock.lastCall![0].system).toBe(system);
	});

	it('refuses one that is too long before calling a model', async () => {
		const systemPrompt = 'a'.repeat(20_001);
		const response = await POST(makeEvent({ modelId: 'deepseek:chat', messages, systemPrompt }));
		expect(response.status).toBe(400);
		expect((await response.json()).error.message).toBe('Use 20,000 characters or fewer.');
		expect(streamText).not.toHaveBeenCalled();
	});

	it.each([
		['refuses a chat that does not fit', 'Be brief.', undefined, { truncate: false, shift: false }],
		[
			'refuses one with variables that does not fit',
			DEFAULT_SYSTEM_PROMPT,
			true,
			{ truncate: false, shift: false }
		],
		['works as before with the default text', DEFAULT_SYSTEM_PROMPT, undefined, {}]
	])('Ollama %s', async (_, systemPrompt, usesVariables, added) => {
		const network = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
		await POST(makeEvent({ modelId: 'ollama:local', messages, systemPrompt, usesVariables }));
		const ollamaFetch = vi.mocked(createOllama).mock.lastCall![0]!.fetch!;
		await ollamaFetch('http://localhost:11434/api/chat', { body: '{"model":"local"}' });
		const body = JSON.parse(network.mock.lastCall![1]!.body as string);
		expect(body).toEqual({ model: 'local', ...added });
	});

	it('keeps prompt text out of the log when a reply fails', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		await POST(makeEvent({ modelId: 'deepseek:chat', messages, systemPrompt: 'SECRET' }));
		const error = Object.assign(new Error('SECRET'), { requestBodyValues: 'SECRET' });
		vi.mocked(streamText).mock.lastCall![0].onError!({ error });
		expect(log).toHaveBeenCalledOnce();
		expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET');
	});
});

describe('temperature', () => {
	const toUIMessageStreamResponse = vi.fn();
	const messages = [{ role: 'user', content: 'hi' }];

	beforeEach(() => {
		toUIMessageStreamResponse.mockReset().mockReturnValue(new Response('stream'));
		vi.mocked(streamText).mockReset();
		vi.mocked(streamText).mockReturnValue({ toUIMessageStreamResponse } as never);
	});

	it.each([
		[0.3, 0.3],
		[null, undefined],
		[undefined, undefined]
	])('of %s is sent as %s', async (temperature, sent) => {
		await POST(makeEvent({ modelId: 'deepseek:chat', messages, temperature }));
		expect(vi.mocked(streamText).mock.lastCall![0].temperature).toBe(sent);
	});

	it('is refused outside the range', async () => {
		const response = await POST(
			makeEvent({ modelId: 'deepseek:chat', messages, temperature: 2.1 })
		);
		expect(response.status).toBe(400);
		expect(streamText).not.toHaveBeenCalled();
	});

	it('is reported to the pane when the AI SDK leaves it out', async () => {
		await POST(makeEvent({ modelId: 'deepseek:chat', messages, temperature: 1 }));
		const { messageMetadata } = toUIMessageStreamResponse.mock.lastCall![0];
		const step = (warnings: object[]) =>
			messageMetadata({ part: { type: 'start-step', warnings } });
		expect(step([{ type: 'unsupported', feature: 'temperature' }])).toEqual({
			isTemperatureDropped: true
		});
		expect(step([{ type: 'unsupported', feature: 'topK' }])).toBeUndefined();
	});
});

describe('isOllamaConnectionError detection', () => {
	it('detects ECONNREFUSED in error code', async () => {
		const originalFetch = globalThis.fetch;
		const err = new Error('connection error');
		(err as NodeJS.ErrnoException).code = 'ECONNREFUSED';
		globalThis.fetch = vi.fn().mockRejectedValue(err);
		try {
			const response = await POST(
				makeEvent({
					modelId: 'ollama:llama3',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(503);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});

describe('isLmStudioConnectionError detection', () => {
	it('detects ECONNREFUSED in error message', async () => {
		const originalFetch = globalThis.fetch;
		globalThis.fetch = vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));
		try {
			const response = await POST(
				makeEvent({
					modelId: 'lmstudio:model-x',
					messages: [{ role: 'user', content: 'hi' }]
				})
			);
			expect(response.status).toBe(503);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});
