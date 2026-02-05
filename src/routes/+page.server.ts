import { fetchAllModels } from '$lib/services/models';
import { listConversations } from '$lib/server/services/conversation';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch }) => {
	const [modelResult, conversations] = await Promise.all([
		fetchAllModels(fetch),
		listConversations()
	]);

	return {
		models: modelResult.models,
		modelErrors: modelResult.errors,
		conversations
	};
};
