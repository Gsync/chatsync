import { env } from '$env/dynamic/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class LmStudioProvider implements IModelProvider {
	readonly type = 'lmstudio' as const;
	readonly requiresApiKey = false;

	isAvailable(): boolean {
		return !!env.LMSTUDIO_BASE_URL;
	}

	async fetchModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]> {
		if (!this.isAvailable()) return [];

		const response = await fetch(`${env.LMSTUDIO_BASE_URL}/v1/models`);
		if (!response.ok) throw new Error('Failed to fetch LM Studio models');

		const data = await response.json();
		return (data.data || []).map((model: { id: string }) => ({
			id: `lmstudio:${model.id}`,
			name: model.id,
			provider: this.type
		}));
	}
}
