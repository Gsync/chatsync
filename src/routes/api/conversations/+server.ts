import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { createConversation, listConversations } from '$lib/server/services/conversation';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { parseChatSettings } from '$lib/utils/chatSettings';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const projectId = url.searchParams.get('projectId');
		if (!projectId) {
			return apiFail('BAD_REQUEST', 'Missing projectId', { status: 400, headers, requestId });
		}
		const conversations = await listConversations(projectId, locals.user!.id);
		if (!conversations) {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		return apiOk(conversations, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to list conversations:`, error);
		return apiFail('INTERNAL', 'Failed to fetch conversations', {
			status: 500,
			headers,
			requestId
		});
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		if (!body?.projectId || typeof body.projectId !== 'string') {
			return apiFail('BAD_REQUEST', 'Missing projectId', { status: 400, headers, requestId });
		}
		const parsed = parseChatSettings(body);
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, { status: 400, headers, requestId });
		}
		const conversation = await createConversation({
			projectId: body.projectId,
			userId: locals.user!.id,
			title: body.title,
			settings: parsed.settings
		});
		if (!conversation) {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		return apiOk(conversation, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to create conversation: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to create conversation', {
			status: 500,
			headers,
			requestId
		});
	}
};
