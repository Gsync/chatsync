import { env } from '$env/dynamic/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class OllamaProvider implements IModelProvider {
	readonly type = 'ollama' as const;
	readonly requiresApiKey = false;

	isAvailable(_userApiKey?: string): boolean {
		return !!env.OLLAMA_BASE_URL;
	}

	async fetchModels(fetch: typeof globalThis.fetch, _userApiKey?: string): Promise<ModelOption[]> {
		if (!this.isAvailable()) return [];

		const response = await fetch(`${env.OLLAMA_BASE_URL}/api/tags`);
		if (!response.ok) throw new Error('Failed to fetch Ollama models');

		const data = await response.json();
		return (data.models || []).map((model: { name: string }) => ({
			id: `ollama:${model.name}`,
			name: model.name,
			provider: this.type
		}));
	}
}
