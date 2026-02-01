import { json } from '@sveltejs/kit';
import { createConversation, listConversations } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	try {
		const conversations = await listConversations();
		return json(conversations);
	} catch (error) {
		console.error('Failed to list conversations:', error);
		return json({ error: 'Failed to fetch conversations' }, { status: 500 });
	}
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json().catch(() => ({}));
		const conversation = await createConversation(body.title);
		return json(conversation, { status: 201 });
	} catch (error) {
		console.error('Failed to create conversation:', error);
		return json({ error: 'Failed to create conversation' }, { status: 500 });
	}
};
