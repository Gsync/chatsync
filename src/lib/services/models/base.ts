import type { ModelOption, ProviderType } from '$lib/types/models';

export interface IModelProvider {
	readonly type: ProviderType;
	isAvailable(): boolean;
	fetchModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]>;
}
