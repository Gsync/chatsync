import { env } from '$env/dynamic/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class DeepseekProvider implements IModelProvider {
	readonly type = 'deepseek' as const;
	readonly requiresApiKey = true;

	isAvailable(userApiKey?: string): boolean {
		return !!(userApiKey || env.DEEPSEEK_API_KEY);
	}

	async fetchModels(fetch: typeof globalThis.fetch, userApiKey?: string): Promise<ModelOption[]> {
		const apiKey = userApiKey || env.DEEPSEEK_API_KEY;
		if (!apiKey) return [];

		const response = await fetch('https://api.deepseek.com/models', {
			headers: { Authorization: `Bearer ${apiKey}` }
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
