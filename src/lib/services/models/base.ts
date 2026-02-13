import type { ModelOption, ProviderType } from '$lib/types/models';

export interface IModelProvider {
	readonly type: ProviderType;
	readonly requiresApiKey: boolean;
	isAvailable(userApiKey?: string): boolean;
	fetchModels(fetch: typeof globalThis.fetch, userApiKey?: string): Promise<ModelOption[]>;
}
