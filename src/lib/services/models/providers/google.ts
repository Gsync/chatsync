import { env } from '$env/dynamic/private';
import type { IModelProvider } from '../base';
import type { ModelOption } from '$lib/types/models';

export class GoogleProvider implements IModelProvider {
	readonly type = 'google' as const;
	readonly requiresApiKey = true;

	isAvailable(userApiKey?: string): boolean {
		return !!(userApiKey || env.GOOGLE_API_KEY);
	}

	async fetchModels(fetch: typeof globalThis.fetch, userApiKey?: string): Promise<ModelOption[]> {
		const apiKey = userApiKey || env.GOOGLE_API_KEY;
		if (!apiKey) return [];

		const response = await fetch(
			`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`
		);
		if (!response.ok) throw new Error('Failed to fetch Google Gemini models');

		const data = await response.json();
		return (data.models || [])
			.filter((m: { name: string }) => m.name.startsWith('models/gemini-'))
			.map((model: { name: string; displayName?: string }) => {
				const id = model.name.replace('models/', '');
				return {
					id: `google:${id}`,
					name: model.displayName || id,
					provider: this.type
				};
			});
	}
}
