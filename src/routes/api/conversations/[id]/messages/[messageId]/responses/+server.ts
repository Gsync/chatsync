import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getConversation, addAssistantResponse } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

interface ResponsePayload {
	modelId: string;
	content: string;
	inputTokens?: number | null;
	outputTokens?: number | null;
	ttftMs?: number | null;
	totalLatencyMs?: number | null;
	finishReason?: string | null;
}

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const userId = locals.user!.id;

	try {
		const conversation = await getConversation(params.id, userId);
		if (!conversation) {
			return apiFail('NOT_FOUND', 'Conversation not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		if (!conversation.messages.some((m) => m.id === params.messageId)) {
			return apiFail('NOT_FOUND', 'Message not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const body = await request.json().catch(() => null);
		if (!body || !Array.isArray(body.responses) || body.responses.length === 0) {
			return apiFail('BAD_REQUEST', 'Missing or invalid responses array', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const responses: ResponsePayload[] = body.responses;
		const saved = [];

		for (const r of responses) {
			if (!r.modelId || typeof r.content !== 'string') {
				return apiFail('BAD_REQUEST', 'Each response must have modelId and content', {
					status: 400,
					headers: { 'x-request-id': requestId },
					requestId
				});
			}

			const [provider, ...modelParts] = r.modelId.split(':');
			const modelName = modelParts.join(':');
			const inputTokens = r.inputTokens ?? null;
			const outputTokens = r.outputTokens ?? null;

			const result = await addAssistantResponse({
				messageId: params.messageId,
				conversationId: params.id,
				content: [{ type: 'text', text: r.content }],
				modelId: r.modelId,
				provider,
				modelName,
				inputTokens,
				outputTokens,
				totalTokens:
					inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null,
				ttftMs: r.ttftMs ?? null,
				totalLatencyMs: r.totalLatencyMs ?? null,
				finishReason: r.finishReason ?? null
			});

			saved.push(result);
		}

		return apiOk(saved, {
			status: 201,
			headers: { 'x-request-id': requestId },
			requestId
		});
	} catch (e) {
		console.error(`[${requestId}] Failed to save responses:`, e);
		return apiFail('INTERNAL', 'Failed to save responses', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
