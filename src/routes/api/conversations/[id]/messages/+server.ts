import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { addUserMessage, getConversation, generateTitle } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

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

		const body = (await request.json().catch(() => ({}))) as { content?: unknown };
		if (!body.content || typeof body.content !== 'string') {
			return apiFail('BAD_REQUEST', 'Missing or invalid content', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const message = await addUserMessage(params.id, body.content, userId);

		if (conversation.messages.length === 0) {
			await generateTitle(params.id, userId);
		}

		return apiOk(message, {
			status: 201,
			headers: { 'x-request-id': requestId },
			requestId
		});
	} catch (e) {
		console.error(`[${requestId}] Failed to add message:`, e);
		return apiFail('INTERNAL', 'Failed to add message', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
