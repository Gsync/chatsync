import { OLLAMA_BASE_URL } from '$env/static/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class OllamaProvider implements IModelProvider {
	readonly type = 'ollama' as const;

	isAvailable(): boolean {
		return !!OLLAMA_BASE_URL;
	}

	async fetchModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]> {
		if (!this.isAvailable()) return [];

		const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
		if (!response.ok) throw new Error('Failed to fetch Ollama models');

		const data = await response.json();
		return (data.models || []).map((model: { name: string }) => ({
			id: `ollama:${model.name}`,
			name: model.name,
			provider: this.type
		}));
	}
}
