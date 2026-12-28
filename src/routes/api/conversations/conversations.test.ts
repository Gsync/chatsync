import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@sveltejs/kit', () => ({
	json: (data: unknown, init?: ResponseInit) =>
		new Response(JSON.stringify(data), {
			status: init?.status ?? 200,
			headers: new Headers(init?.headers as HeadersInit)
		})
}));

vi.mock('$lib/server/services/conversation', () => ({
	listConversations: vi.fn(),
	createConversation: vi.fn(),
	getConversation: vi.fn(),
	deleteConversation: vi.fn(),
	saveTurn: vi.fn(),
	generateTitle: vi.fn()
}));

vi.mock('$lib/server/services/evaluation', () => ({
	getEvaluations: vi.fn()
}));

import { GET as evaluationsGET } from './[id]/evaluations/+server';
import { getEvaluations } from '$lib/server/services/evaluation';
import { GET as listGET, POST as listPOST } from './+server';
import { GET as detailGET, DELETE as detailDELETE } from './[id]/+server';
import { POST as messagesPOST } from './[id]/messages/+server';
import {
	listConversations,
	createConversation,
	getConversation,
	deleteConversation,
	saveTurn,
	generateTitle
} from '$lib/server/services/conversation';

const USER = { id: 'user-1' };
const LIST_URL = new URL('http://localhost/api/conversations?projectId=p1');

function makeEvent(overrides: Record<string, unknown> = {}) {
	const request = new Request('http://localhost/api/conversations', { method: 'GET' });
	return {
		request,
		locals: { user: USER },
		params: {},
		...overrides
	} as never;
}

function makeJsonRequest(url: string, body: unknown, method = 'POST'): Request {
	return new Request(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: body === null ? 'invalid' : JSON.stringify(body)
	});
}

beforeEach(() => {
	vi.restoreAllMocks();
});

describe('GET /api/conversations', () => {
	it('returns list of conversations', async () => {
		const convs = [{ id: 'c1', title: 'Chat 1' }];
		vi.mocked(listConversations).mockResolvedValue(convs as never);

		const response = await listGET(makeEvent({ url: LIST_URL }));
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(convs);
	});

	it('returns 500 when service throws', async () => {
		vi.mocked(listConversations).mockRejectedValue(new Error('db error'));

		const response = await listGET(makeEvent({ url: LIST_URL }));
		expect(response.status).toBe(500);
		const body = await response.json();
		expect(body.ok).toBe(false);
		expect(body.error.message).toContain('Failed to fetch conversations');
	});
});

describe('POST /api/conversations', () => {
	it('creates a conversation and returns 201', async () => {
		const conv = { id: 'c2', title: null };
		vi.mocked(createConversation).mockResolvedValue(conv as never);

		const response = await listPOST(
			makeEvent({
				request: makeJsonRequest('http://localhost/api/conversations', { projectId: 'p1' })
			})
		);
		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(conv);
	});

	it('saves the system prompt and temperature with the chat', async () => {
		vi.mocked(createConversation).mockResolvedValue({ id: 'c2' } as never);
		const body = { projectId: 'p1', systemPrompt: 'Be brief.', temperature: 0.3 };
		await listPOST(makeEvent({ request: makeJsonRequest(LIST_URL.href, body) }));
		expect(createConversation).toHaveBeenCalledWith(
			expect.objectContaining({ settings: { systemPrompt: 'Be brief.', temperature: 0.3 } })
		);
	});

	it('refuses a system prompt that is too long', async () => {
		vi.mocked(createConversation).mockReset();
		const body = { projectId: 'p1', systemPrompt: 'a'.repeat(20_001) };
		const response = await listPOST(makeEvent({ request: makeJsonRequest(LIST_URL.href, body) }));
		expect(response.status).toBe(400);
		expect(createConversation).not.toHaveBeenCalled();
	});

	it('returns 500 when creation fails', async () => {
		vi.mocked(createConversation).mockRejectedValue(new Error('insert error'));

		const response = await listPOST(
			makeEvent({
				request: makeJsonRequest('http://localhost/api/conversations', { projectId: 'p1' })
			})
		);
		expect(response.status).toBe(500);
		const body = await response.json();
		expect(body.ok).toBe(false);
	});
});

describe('GET /api/conversations/:id', () => {
	it('returns conversation when found', async () => {
		const conv = { id: 'c1', title: 'Chat', messages: [] };
		vi.mocked(getConversation).mockResolvedValue(conv as never);

		const response = await detailGET(makeEvent({ params: { id: 'c1' } }));
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(conv);
	});

	it('returns 404 when conversation not found', async () => {
		vi.mocked(getConversation).mockResolvedValue(null as never);

		const response = await detailGET(makeEvent({ params: { id: 'missing' } }));
		expect(response.status).toBe(404);
		const body = await response.json();
		expect(body.ok).toBe(false);
		expect(body.error.message).toContain('not found');
	});

	it('returns 500 when service throws', async () => {
		vi.mocked(getConversation).mockRejectedValue(new Error('db error'));

		const response = await detailGET(makeEvent({ params: { id: 'c1' } }));
		expect(response.status).toBe(500);
		const body = await response.json();
		expect(body.ok).toBe(false);
	});
});

describe('DELETE /api/conversations/:id', () => {
	it('returns 204 on success', async () => {
		vi.mocked(deleteConversation).mockResolvedValue(undefined as never);

		const response = await detailDELETE(makeEvent({ params: { id: 'c1' } }));
		expect(response.status).toBe(204);
	});

	it('returns 500 when delete fails', async () => {
		vi.mocked(deleteConversation).mockRejectedValue(new Error('db error'));

		const response = await detailDELETE(makeEvent({ params: { id: 'c1' } }));
		expect(response.status).toBe(500);
		const body = await response.json();
		expect(body.ok).toBe(false);
	});
});

describe('POST /api/conversations/:id/messages', () => {
	const replies = [
		{
			modelId: 'deepseek:chat',
			content: 'hi',
			inputTokens: 10,
			outputTokens: 20,
			ttftMs: 100,
			totalLatencyMs: 500
		},
		{ modelId: 'ollama:qwen3:8b', content: 'hey' }
	];
	const savedTurn = { id: 'm2', assistantResponses: [{ id: 'r1' }, { id: 'r2' }] };

	function postTurn(body: unknown) {
		return messagesPOST(
			makeEvent({ params: { id: 'c1' }, request: makeJsonRequest('http://localhost', body) })
		);
	}

	beforeEach(() => {
		vi.mocked(saveTurn)
			.mockReset()
			.mockResolvedValue(savedTurn as never);
		vi.mocked(generateTitle).mockReset().mockResolvedValue(undefined);
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [{ id: 'm1' }] } as never);
	});

	it('saves the whole turn and returns 201', async () => {
		const response = await postTurn({ content: 'hello', responses: replies });

		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(savedTurn);
		expect(saveTurn).toHaveBeenCalledExactlyOnceWith({
			conversationId: 'c1',
			content: 'hello',
			replies
		});
	});

	it('fills in a template and saves it with the values it uses', async () => {
		const values = { a: 'Ana', extra: 'x' };
		const response = await postTurn({ template: 'Hi {{a}}', values, responses: replies });

		expect(response.status).toBe(201);
		expect(saveTurn).toHaveBeenCalledExactlyOnceWith({
			conversationId: 'c1',
			content: 'Hi Ana',
			filled: { template: 'Hi {{a}}', values: { a: 'Ana' } },
			replies
		});
	});

	it('saves an empty reply', async () => {
		const response = await postTurn({
			content: 'hello',
			responses: [{ modelId: 'x:y', content: '' }]
		});

		expect(response.status).toBe(201);
	});

	it.each([
		['content is missing', { responses: replies }, 'Missing or invalid content'],
		['content is not a string', { content: 123, responses: replies }, 'Missing or invalid content'],
		[
			'a value is missing',
			{ template: 'Hi {{a}}', values: {}, responses: replies },
			'Missing value for a'
		],
		['responses is missing', { content: 'hello' }, 'Missing or invalid responses array'],
		[
			'responses is empty',
			{ content: 'hello', responses: [] },
			'Missing or invalid responses array'
		],
		[
			'a reply has no modelId',
			{ content: 'hello', responses: [replies[0], { content: 'hi' }] },
			'Each response must have modelId and content'
		],
		[
			'a reply has no content',
			{ content: 'hello', responses: [replies[0], { modelId: 'x:y' }] },
			'Each response must have modelId and content'
		],
		[
			'a reply is null',
			{ content: 'hello', responses: [null] },
			'Each response must have modelId and content'
		]
	])('returns 400 when %s', async (_case, body, message) => {
		const response = await postTurn(body);

		expect(response.status).toBe(400);
		expect((await response.json()).error.message).toBe(message);
		expect(saveTurn).not.toHaveBeenCalled();
	});

	it('returns 404 when conversation not found', async () => {
		vi.mocked(getConversation).mockResolvedValue(null as never);

		const response = await postTurn({ content: 'hello', responses: replies });

		expect(response.status).toBe(404);
		expect(saveTurn).not.toHaveBeenCalled();
	});

	it('returns 500 without generating a title when saving fails', async () => {
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);
		vi.mocked(saveTurn).mockRejectedValue(new Error('db error'));

		const response = await postTurn({ content: 'hello', responses: replies });

		expect(response.status).toBe(500);
		expect(generateTitle).not.toHaveBeenCalled();
	});

	it('keeps message text out of the log when saving or the title fails', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = Object.assign(new Error('params: SECRET'), { params: ['SECRET'] });
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);
		vi.mocked(saveTurn).mockRejectedValueOnce(failure);
		await postTurn({ content: 'SECRET', responses: replies });
		vi.mocked(generateTitle).mockRejectedValueOnce(failure);
		await postTurn({ content: 'SECRET', responses: replies });
		vi.mocked(saveTurn).mockRejectedValueOnce(failure);
		await postTurn({ template: 'SECRET {{a}}', values: { a: 'SECRET' }, responses: replies });

		expect(log).toHaveBeenCalledTimes(3);
		expect(log.mock.calls.flat().every((part) => typeof part === 'string')).toBe(true);
		expect(log.mock.calls.join()).not.toContain('SECRET');
	});

	it('generates the title for the first turn only', async () => {
		await postTurn({ content: 'hello', responses: replies });
		expect(generateTitle).not.toHaveBeenCalled();

		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);
		await postTurn({ content: 'hello', responses: replies });
		expect(generateTitle).toHaveBeenCalledExactlyOnceWith('c1', USER.id);
	});

	it('still returns 201 when generating the title fails', async () => {
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);
		vi.mocked(generateTitle).mockRejectedValue(new Error('title error'));

		const response = await postTurn({ content: 'hello', responses: replies });

		expect(response.status).toBe(201);
		expect((await response.json()).data).toEqual(savedTurn);
	});
});

describe('GET /api/conversations/:id/evaluations', () => {
	beforeEach(() => {
		vi.mocked(getEvaluations).mockReset();
	});

	it("returns the chat's evaluation history", async () => {
		const history = [{ id: 'e2' }, { id: 'e1' }];
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);
		vi.mocked(getEvaluations).mockResolvedValue(history as never);

		const response = await evaluationsGET(makeEvent({ params: { id: 'c1' } }));

		expect(response.status).toBe(200);
		expect((await response.json()).data).toEqual(history);
		expect(getEvaluations).toHaveBeenCalledExactlyOnceWith('c1');
	});

	it("rejects someone else's conversation before reading history", async () => {
		vi.mocked(getConversation).mockResolvedValue(null);

		const response = await evaluationsGET(makeEvent({ params: { id: 'other' } }));

		expect(response.status).toBe(404);
		expect((await response.json()).error.code).toBe('NOT_FOUND');
		expect(getConversation).toHaveBeenLastCalledWith('other', USER.id);
		expect(getEvaluations).not.toHaveBeenCalled();
	});
});
