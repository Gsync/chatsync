import { registry } from '$lib/services/models/registry';
import { listUserApiKeys } from '$lib/server/services/apiKeys';
import { getUserRubric } from '$lib/server/services/evaluation';
import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const providers = registry.getKeyBasedProviders().map((p) => ({
		type: p.type,
		displayName: PROVIDER_DISPLAY_NAMES[p.type]
	}));

	const storedKeys = await listUserApiKeys(locals.user!.id);
	const rubric = await getUserRubric(locals.user!.id);

	return {
		providers,
		storedKeys,
		rubric,
		user: locals.user!
	};
};
