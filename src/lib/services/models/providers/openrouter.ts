import { OPENROUTER_API_KEY } from '$env/static/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class OpenRouterProvider implements IModelProvider {
	readonly type = 'openrouter' as const;

	isAvailable(): boolean {
		return !!OPENROUTER_API_KEY;
	}

	async fetchModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]> {
		if (!this.isAvailable()) return [];

		const response = await fetch('https://openrouter.ai/api/v1/models', {
			headers: { Authorization: `Bearer ${OPENROUTER_API_KEY}` }
		});
		if (!response.ok) throw new Error('Failed to fetch OpenRouter models');

		const data = await response.json();
		return (data.data || []).map((model: { id: string; name?: string }) => {
			const vendor = model.id.split('/')[0] || 'other';
			return {
				id: `openrouter:${model.id}`,
				name: model.name || model.id,
				provider: this.type,
				group: vendor
			};
		});
	}
}
