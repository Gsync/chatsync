import { fetchAllModels } from '$lib/services/models';
import { listConversations } from '$lib/server/services/conversation';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, locals }) => {
	const [modelResult, conversations] = await Promise.all([
		fetchAllModels(fetch),
		listConversations(locals.user!.id)
	]);

	return {
		user: locals.user!,
		models: modelResult.models,
		modelErrors: modelResult.errors,
		conversations
	};
};
