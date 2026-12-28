import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { generateTitle, getConversation, saveTurn } from '$lib/server/services/conversation';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import type { ReplyPayload } from '$lib/types/database';
import { parseUserMessage } from '$lib/utils/variables';
import type { RequestHandler } from './$types';

function isReply(value: unknown): value is ReplyPayload {
	const reply = value as Partial<ReplyPayload> | null;
	return !!reply?.modelId && typeof reply.modelId === 'string' && typeof reply.content === 'string';
}

function hasValidFinishReason({ finishReason }: { finishReason?: unknown }): boolean {
	return finishReason == null || typeof finishReason === 'string';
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

		const body = (await request.json().catch(() => ({}))) as {
			content?: unknown;
			template?: unknown;
			values?: unknown;
			responses?: unknown;
		};
		const parsed = parseUserMessage(body);
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		if (!Array.isArray(body.responses) || body.responses.length === 0) {
			return apiFail('BAD_REQUEST', 'Missing or invalid responses array', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		if (!body.responses.every(isReply)) {
			return apiFail('BAD_REQUEST', 'Each response must have modelId and content', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		if (!body.responses.every(hasValidFinishReason)) {
			return apiFail('BAD_REQUEST', 'finishReason must be text', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const turn = await saveTurn({
			conversationId: params.id,
			content: parsed.content,
			filled: parsed.filled,
			replies: body.responses
		});

		if (conversation.messages.length === 0) {
			try {
				await generateTitle(params.id, userId);
			} catch (e) {
				console.error(`[${requestId}] Failed to generate title: ${summarizeError(e)}`);
			}
		}

		return apiOk(turn, {
			status: 201,
			headers: { 'x-request-id': requestId },
			requestId
		});
	} catch (e) {
		console.error(`[${requestId}] Failed to add message: ${summarizeError(e)}`);
		return apiFail('INTERNAL', 'Failed to add message', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
