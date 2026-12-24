import { generateObject } from 'ai';
import { beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { isPromptTooLongError } from '$lib/server/services/evaluation/promptTooLong';
import { resolveModel } from './resolveModel';

vi.mock('$env/dynamic/private', () => ({ env: { OLLAMA_BASE_URL: 'http://ollama.test' } }));
vi.mock('$lib/server/services/apiKeys', () => ({ getDecryptedKey: async () => null }));

const TOO_LONG =
	'the prompt is longer than the context length currently available to the model; shorten the prompt';

const chatBodies: Record<string, unknown>[] = [];

function stubOllama(chatResponse: () => Response): void {
	vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
		if (!String(input).endsWith('/api/chat')) return Response.json({ models: [] });
		chatBodies.push(JSON.parse(init!.body as string));
		return chatResponse();
	});
}

function chatReply(content: string, doneReason: string): Response {
	return Response.json({
		model: 'judge',
		created_at: '2026-01-01T00:00:00Z',
		message: { role: 'assistant', content },
		done: true,
		done_reason: doneReason
	});
}

async function judge(contextSize?: number) {
	const signal = new AbortController().signal;
	const resolved = await resolveModel('ollama:judge', 'u', {
		requestId: 'test-id',
		signal,
		contextSize
	});
	if (!resolved.ok) throw new Error('The model was not resolved');
	return generateObject({
		model: resolved.model,
		schema: z.object({ winner: z.string() }),
		prompt: 'Compare',
		maxOutputTokens: 100
	});
}

beforeEach(() => {
	chatBodies.length = 0;
});

it('makes Ollama refuse a prompt that does not fit the context size', async () => {
	stubOllama(() => chatReply('{"winner":"A"}', 'stop'));
	expect((await judge(32_000)).object).toEqual({ winner: 'A' });
	expect(chatBodies).toHaveLength(1);
	expect(chatBodies[0]).toMatchObject({
		options: { num_ctx: 32_000, num_predict: 100 },
		truncate: false,
		shift: false
	});
});

it("leaves a normal chat's context settings alone", async () => {
	stubOllama(() => chatReply('{"winner":"A"}', 'stop'));
	await judge();
	expect(chatBodies[0].options).not.toHaveProperty('num_ctx');
	expect(chatBodies[0]).not.toHaveProperty('truncate');
	expect(chatBodies[0]).not.toHaveProperty('shift');
});

it("reports Ollama's too-long error after one request", async () => {
	stubOllama(() => Response.json({ error: TOO_LONG }, { status: 400 }));
	const error = await judge(32_000).catch((e: unknown) => e);
	expect(isPromptTooLongError(error)).toBe(true);
	expect(chatBodies).toHaveLength(1);
});

it('rejects a cut-off reply after one request', async () => {
	stubOllama(() => chatReply('{"winner":"A', 'length'));
	await expect(judge(32_000)).rejects.toThrow();
	expect(chatBodies).toHaveLength(1);
});
