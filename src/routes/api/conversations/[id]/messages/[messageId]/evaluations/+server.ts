import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getConversation } from '$lib/server/services/conversation';
import { getEvaluationsForMessage } from '$lib/server/services/evaluation';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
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

		const evaluationHistory = await getEvaluationsForMessage(params.messageId);
		return apiOk(evaluationHistory, { headers: { 'x-request-id': requestId }, requestId });
	} catch (e) {
		console.error(`[${requestId}] Failed to fetch evaluation history:`, e);
		return apiFail('INTERNAL', 'Failed to fetch evaluation history', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
