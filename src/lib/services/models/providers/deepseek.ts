import { DEEPSEEK_API_KEY } from '$env/static/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class DeepseekProvider implements IModelProvider {
	readonly type = 'deepseek' as const;

	isAvailable(): boolean {
		return !!DEEPSEEK_API_KEY;
	}

	async fetchModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]> {
		if (!this.isAvailable()) return [];

		const response = await fetch('https://api.deepseek.com/models', {
			headers: { Authorization: `Bearer ${DEEPSEEK_API_KEY}` }
		});
		if (!response.ok) throw new Error('Failed to fetch Deepseek models');

		const data = await response.json();
		return (data.data || []).map((model: { id: string }) => ({
			id: `deepseek:${model.id}`,
			name: model.id,
			provider: this.type
		}));
	}
}
