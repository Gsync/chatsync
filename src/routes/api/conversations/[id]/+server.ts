import { json, error } from '@sveltejs/kit';
import { getConversation, deleteConversation } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	try {
		const conversation = await getConversation(params.id);
		if (!conversation) {
			throw error(404, 'Conversation not found');
		}
		return json(conversation);
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		console.error('Failed to get conversation:', e);
		return json({ error: 'Failed to fetch conversation' }, { status: 500 });
	}
};

export const DELETE: RequestHandler = async ({ params }) => {
	try {
		await deleteConversation(params.id);
		return new Response(null, { status: 204 });
	} catch (e) {
		console.error('Failed to delete conversation:', e);
		return json({ error: 'Failed to delete conversation' }, { status: 500 });
	}
};
