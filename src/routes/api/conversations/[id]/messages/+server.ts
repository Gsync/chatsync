import { json, error } from '@sveltejs/kit';
import { addUserMessage, getConversation, generateTitle } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	try {
		const conversation = await getConversation(params.id);
		if (!conversation) {
			throw error(404, 'Conversation not found');
		}

		const { content } = await request.json();
		if (!content || typeof content !== 'string') {
			throw error(400, 'Missing or invalid content');
		}

		const message = await addUserMessage(params.id, content);

		// Generate title if this is the first message
		if (conversation.messages.length === 0) {
			await generateTitle(params.id);
		}

		return json(message, { status: 201 });
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		console.error('Failed to add message:', e);
		return json({ error: 'Failed to add message' }, { status: 500 });
	}
};
