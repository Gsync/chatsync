import { registry } from '$lib/services/models/registry';
import { listUserApiKeys } from '$lib/server/services/apiKeys';
import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const providers = registry.getKeyBasedProviders().map((p) => ({
		type: p.type,
		displayName: PROVIDER_DISPLAY_NAMES[p.type]
	}));

	const storedKeys = await listUserApiKeys(locals.user!.id);

	return {
		providers,
		storedKeys,
		user: locals.user!
	};
};
