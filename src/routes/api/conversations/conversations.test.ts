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
	addUserMessage: vi.fn(),
	generateTitle: vi.fn(),
	addAssistantResponse: vi.fn()
}));

vi.mock('$lib/server/services/evaluation', () => ({
	getEvaluationsForMessage: vi.fn()
}));

import { GET as evaluationsGET } from './[id]/messages/[messageId]/evaluations/+server';
import { getEvaluationsForMessage } from '$lib/server/services/evaluation';
import { GET as listGET, POST as listPOST } from './+server';
import { GET as detailGET, DELETE as detailDELETE } from './[id]/+server';
import { POST as messagesPOST } from './[id]/messages/+server';
import { POST as responsesPOST } from './[id]/messages/[messageId]/responses/+server';
import {
	listConversations,
	createConversation,
	getConversation,
	deleteConversation,
	addUserMessage,
	generateTitle,
	addAssistantResponse
} from '$lib/server/services/conversation';

const USER = { id: 'user-1' };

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

		const response = await listGET(makeEvent());
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(convs);
	});

	it('returns 500 when service throws', async () => {
		vi.mocked(listConversations).mockRejectedValue(new Error('db error'));

		const response = await listGET(makeEvent());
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
				request: makeJsonRequest('http://localhost/api/conversations', {})
			})
		);
		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(conv);
	});

	it('returns 500 when creation fails', async () => {
		vi.mocked(createConversation).mockRejectedValue(new Error('insert error'));

		const response = await listPOST(
			makeEvent({
				request: makeJsonRequest('http://localhost/api/conversations', {})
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
	it('saves a message and returns 201', async () => {
		const conv = { id: 'c1', messages: [{ id: 'm1' }] };
		vi.mocked(getConversation).mockResolvedValue(conv as never);
		const msg = { id: 'm2', content: 'hello' };
		vi.mocked(addUserMessage).mockResolvedValue(msg as never);

		const response = await messagesPOST(
			makeEvent({
				params: { id: 'c1' },
				request: makeJsonRequest('http://localhost', { content: 'hello' })
			})
		);
		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toEqual(msg);
	});

	it('generates title for first message', async () => {
		const conv = { id: 'c1', messages: [] };
		vi.mocked(getConversation).mockResolvedValue(conv as never);
		vi.mocked(addUserMessage).mockResolvedValue({ id: 'm1' } as never);
		vi.mocked(generateTitle).mockResolvedValue(undefined as never);

		await messagesPOST(
			makeEvent({
				params: { id: 'c1' },
				request: makeJsonRequest('http://localhost', { content: 'hello' })
			})
		);
		expect(generateTitle).toHaveBeenCalledWith('c1', USER.id);
	});

	it('returns 404 when conversation not found', async () => {
		vi.mocked(getConversation).mockResolvedValue(null as never);

		const response = await messagesPOST(
			makeEvent({
				params: { id: 'missing' },
				request: makeJsonRequest('http://localhost', { content: 'hello' })
			})
		);
		expect(response.status).toBe(404);
	});

	it('returns 400 when content is missing', async () => {
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);

		const response = await messagesPOST(
			makeEvent({
				params: { id: 'c1' },
				request: makeJsonRequest('http://localhost', {})
			})
		);
		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error.message).toContain('Missing or invalid content');
	});

	it('returns 400 when content is not a string', async () => {
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [] } as never);

		const response = await messagesPOST(
			makeEvent({
				params: { id: 'c1' },
				request: makeJsonRequest('http://localhost', { content: 123 })
			})
		);
		expect(response.status).toBe(400);
	});
});

const outsideMessageIds = ['other-conversation-message', 'missing'];

describe('POST /api/conversations/:id/messages/:mid/responses', () => {
	beforeEach(() => {
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [{ id: 'm1' }] } as never);
		vi.mocked(addAssistantResponse).mockClear();
	});

	it.each(outsideMessageIds)('rejects %s before saving', async (messageId) => {
		const response = await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId },
				request: makeJsonRequest('http://localhost', {
					responses: [{ modelId: 'x:y', content: 'hi' }]
				})
			})
		);

		expect(response.status).toBe(404);
		expect((await response.json()).error.code).toBe('NOT_FOUND');
		expect(addAssistantResponse).not.toHaveBeenCalled();
	});

	it('saves responses and returns 201', async () => {
		const saved = { id: 'r1', modelId: 'deepseek:chat' };
		vi.mocked(addAssistantResponse).mockResolvedValue(saved as never);

		const response = await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', {
					responses: [{ modelId: 'deepseek:chat', content: 'hello' }]
				})
			})
		);
		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.ok).toBe(true);
		expect(body.data).toHaveLength(1);
	});

	it('returns 404 when conversation not found', async () => {
		vi.mocked(getConversation).mockResolvedValue(null as never);

		const response = await responsesPOST(
			makeEvent({
				params: { id: 'missing', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', {
					responses: [{ modelId: 'x:y', content: 'hi' }]
				})
			})
		);
		expect(response.status).toBe(404);
	});

	it('returns 400 when responses array is missing', async () => {

		const response = await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', { responses: [] })
			})
		);
		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error.message).toContain('Missing or invalid responses');
	});

	it('returns 400 when a response is missing modelId', async () => {

		const response = await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', {
					responses: [{ content: 'hello' }]
				})
			})
		);
		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error.message).toContain('modelId and content');
	});

	it('returns 400 when a response is missing content', async () => {

		const response = await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', {
					responses: [{ modelId: 'x:y' }]
				})
			})
		);
		expect(response.status).toBe(400);
	});

	it('passes token metrics to addAssistantResponse', async () => {
		vi.mocked(addAssistantResponse).mockResolvedValue({ id: 'r1' } as never);

		await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', {
					responses: [
						{
							modelId: 'deepseek:chat',
							content: 'hello',
							inputTokens: 10,
							outputTokens: 20,
							ttftMs: 100,
							totalLatencyMs: 500
						}
					]
				})
			})
		);

		expect(addAssistantResponse).toHaveBeenCalledWith(
			expect.objectContaining({
				inputTokens: 10,
				outputTokens: 20,
				totalTokens: 30,
				ttftMs: 100,
				totalLatencyMs: 500
			})
		);
	});

	it('returns 500 when service throws', async () => {
		vi.mocked(addAssistantResponse).mockRejectedValue(new Error('db error'));

		const response = await responsesPOST(
			makeEvent({
				params: { id: 'c1', messageId: 'm1' },
				request: makeJsonRequest('http://localhost', {
					responses: [{ modelId: 'x:y', content: 'hi' }]
				})
			})
		);
		expect(response.status).toBe(500);
	});
});

describe('GET /api/conversations/:id/messages/:mid/evaluations', () => {
	beforeEach(() => {
		vi.mocked(getConversation).mockResolvedValue({ id: 'c1', messages: [{ id: 'm1' }] } as never);
		vi.mocked(getEvaluationsForMessage).mockClear();
	});

	it('returns evaluation history for a message in the conversation', async () => {
		const history = [{ id: 'e1', messageId: 'm1' }];
		vi.mocked(getEvaluationsForMessage).mockResolvedValue(history as never);

		const response = await evaluationsGET(makeEvent({ params: { id: 'c1', messageId: 'm1' } }));

		expect(response.status).toBe(200);
		expect((await response.json()).data).toEqual(history);
		expect(getEvaluationsForMessage).toHaveBeenCalledWith('m1');
	});

	it.each(outsideMessageIds)('rejects %s before reading history', async (messageId) => {
		const response = await evaluationsGET(makeEvent({ params: { id: 'c1', messageId } }));

		expect(response.status).toBe(404);
		expect((await response.json()).error.code).toBe('NOT_FOUND');
		expect(getEvaluationsForMessage).not.toHaveBeenCalled();
	});
});
