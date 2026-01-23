import { OLLAMA_BASE_URL, DEEPSEEK_API_KEY } from '$env/static/private';
import type { PageServerLoad } from './$types';

interface ModelOption {
	id: string;
	name: string;
	provider: 'ollama' | 'deepseek';
}

async function fetchOllamaModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]> {
	if (!OLLAMA_BASE_URL) return [];
	const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
	if (!response.ok) throw new Error('Failed to fetch Ollama models');
	const data = await response.json();
	return (data.models || []).map((model: { name: string }) => ({
		id: `ollama:${model.name}`,
		name: model.name,
		provider: 'ollama' as const
	}));
}

async function fetchDeepseekModels(fetch: typeof globalThis.fetch): Promise<ModelOption[]> {
	if (!DEEPSEEK_API_KEY) return [];
	const response = await fetch('https://api.deepseek.com/models', {
		headers: { Authorization: `Bearer ${DEEPSEEK_API_KEY}` }
	});
	if (!response.ok) throw new Error('Failed to fetch Deepseek models');
	const data = await response.json();
	return (data.data || []).map((model: { id: string }) => ({
		id: `deepseek:${model.id}`,
		name: model.id,
		provider: 'deepseek' as const
	}));
}

export const load: PageServerLoad = async ({ fetch }) => {
	const results = await Promise.allSettled([fetchOllamaModels(fetch), fetchDeepseekModels(fetch)]);
	const models: ModelOption[] = [];
	for (const result of results) {
		if (result.status === 'fulfilled') {
			models.push(...result.value);
		}
	}
	return { models };
};
