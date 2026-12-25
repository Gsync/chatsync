import { fetchAllModels } from '$lib/services/models';
import { registry } from '$lib/services/models/registry';
import { listConversations } from '$lib/server/services/conversation';
import { getEvalLimits } from '$lib/server/services/evaluation';
import { getDecryptedKey } from '$lib/server/services/apiKeys';
import type { ProviderType } from '$lib/types/models';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const userId = locals.user!.id;

	const conversations = await listConversations(userId);
	const evalLimits = await getEvalLimits(userId);

	const modelsPromise = (async () => {
		const keyBasedProviders = registry.getKeyBasedProviders();
		const keyEntries = await Promise.all(
			keyBasedProviders.map(async (p) => {
				const key = await getDecryptedKey(userId, p.type);
				return key ? ([p.type, key] as [ProviderType, string]) : null;
			})
		);
		const userKeys = new Map<ProviderType, string>(
			keyEntries.filter((e): e is [ProviderType, string] => e !== null)
		);
		return fetchAllModels(globalThis.fetch, userKeys);
	})();

	return {
		user: locals.user!,
		models: modelsPromise,
		conversations,
		evalLimits
	};
};
