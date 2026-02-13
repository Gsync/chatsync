import { fetchAllModels } from '$lib/services/models';
import { registry } from '$lib/services/models/registry';
import { listConversations } from '$lib/server/services/conversation';
import { getDecryptedKey } from '$lib/server/services/apiKeys';
import type { ProviderType } from '$lib/types/models';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, locals }) => {
	const userId = locals.user!.id;

	const keyBasedProviders = registry.getKeyBasedProviders();
	const keyEntries = await Promise.all(
		keyBasedProviders.map(async (p) => {
			const key = await getDecryptedKey(userId, p.type);
			return key ? [p.type, key] as [ProviderType, string] : null;
		})
	);
	const userKeys = new Map<ProviderType, string>(
		keyEntries.filter((e): e is [ProviderType, string] => e !== null)
	);

	const [modelResult, conversations] = await Promise.all([
		fetchAllModels(fetch, userKeys),
		listConversations(userId)
	]);

	return {
		user: locals.user!,
		models: modelResult.models,
		modelErrors: modelResult.errors,
		conversations
	};
};
