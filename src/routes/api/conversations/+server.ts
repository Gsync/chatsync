import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { createConversation, listConversations } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const conversations = await listConversations(locals.user!.id);
		return apiOk(conversations, { headers: { 'x-request-id': requestId }, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to list conversations:`, error);
		return apiFail('INTERNAL', 'Failed to fetch conversations', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request } as never);
	try {
		const body = await request.json().catch(() => ({}));
		const conversation = await createConversation(locals.user!.id, body.title);
		return apiOk(conversation, {
			status: 201,
			headers: { 'x-request-id': requestId },
			requestId
		});
	} catch (error) {
		console.error(`[${requestId}] Failed to create conversation:`, error);
		return apiFail('INTERNAL', 'Failed to create conversation', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
