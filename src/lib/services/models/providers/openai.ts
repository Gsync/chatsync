import { env } from '$env/dynamic/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

const CHAT_MODEL_PREFIXES = ['gpt-', 'o1-', 'o3-', 'chatgpt-'];

export class OpenaiProvider implements IModelProvider {
	readonly type = 'openai' as const;
	readonly requiresApiKey = true;

	isAvailable(userApiKey?: string): boolean {
		return !!(userApiKey || env.OPENAI_API_KEY);
	}

	async fetchModels(fetch: typeof globalThis.fetch, userApiKey?: string): Promise<ModelOption[]> {
		const apiKey = userApiKey || env.OPENAI_API_KEY;
		if (!apiKey) return [];

		const response = await fetch('https://api.openai.com/v1/models', {
			headers: { Authorization: `Bearer ${apiKey}` }
		});
		if (!response.ok) throw new Error('Failed to fetch OpenAI models');

		const data = await response.json();
		return (data.data || [])
			.filter((m: { id: string }) => CHAT_MODEL_PREFIXES.some((p) => m.id.startsWith(p)))
			.map((model: { id: string }) => ({
				id: `openai:${model.id}`,
				name: model.id,
				provider: this.type
			}));
	}
}
