import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getConversation, deleteConversation } from '$lib/server/services/conversation';
import { updateConversationJudge } from '$lib/server/services/evaluation';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const conversation = await getConversation(params.id, locals.user!.id);
		if (!conversation) {
			return apiFail('NOT_FOUND', 'Conversation not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		return apiOk(conversation, { headers: { 'x-request-id': requestId }, requestId });
	} catch (e) {
		console.error(`[${requestId}] Failed to get conversation:`, e);
		return apiFail('INTERNAL', 'Failed to fetch conversation', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const body = await request.json().catch(() => null);
		if (!body || typeof body !== 'object' || !('judgeModelId' in body)) {
			return apiFail('BAD_REQUEST', 'Missing judgeModelId', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const { judgeModelId } = body as { judgeModelId: string | null };
		await updateConversationJudge(params.id, locals.user!.id, judgeModelId);
		return new Response(null, { status: 204, headers: { 'x-request-id': requestId } });
	} catch (e) {
		console.error(`[${requestId}] Failed to update judge:`, e);
		return apiFail('INTERNAL', 'Failed to update judge model', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};

export const DELETE: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		await deleteConversation(params.id, locals.user!.id);
		return new Response(null, { status: 204, headers: { 'x-request-id': requestId } });
	} catch (e) {
		console.error(`[${requestId}] Failed to delete conversation:`, e);
		return apiFail('INTERNAL', 'Failed to delete conversation', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
