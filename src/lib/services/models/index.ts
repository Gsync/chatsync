import type { FetchModelsResult } from '$lib/types/models';
import { registry } from './registry';

export async function fetchAllModels(fetch: typeof globalThis.fetch): Promise<FetchModelsResult> {
	const providers = registry.getAvailable();
	const results = await Promise.allSettled(
		providers.map((provider) => provider.fetchModels(fetch))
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
