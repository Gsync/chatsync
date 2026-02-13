import type { FetchModelsResult, ProviderType } from '$lib/types/models';
import { registry } from './registry';

export async function fetchAllModels(
	fetch: typeof globalThis.fetch,
	userKeys?: Map<ProviderType, string>
): Promise<FetchModelsResult> {
	const providers = registry.getAvailable(userKeys);
	const results = await Promise.allSettled(
		providers.map((provider) => provider.fetchModels(fetch, userKeys?.get(provider.type)))
	);

	const fetchResult: FetchModelsResult = {
		models: [],
		errors: []
	};

	results.forEach((result, index) => {
		const provider = providers[index];
		if (result.status === 'fulfilled') {
			fetchResult.models.push(...result.value);
		} else {
			fetchResult.errors.push({
				provider: provider.type,
				error: result.reason?.message || 'Unknown error'
			});
		}
	});

	return fetchResult;
}

export { registry as modelProviderRegistry };
