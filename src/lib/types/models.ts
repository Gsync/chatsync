export type ProviderType = 'ollama' | 'deepseek' | 'openrouter';

export const PROVIDER_DISPLAY_NAMES: Record<ProviderType, string> = {
	ollama: 'Ollama',
	deepseek: 'DeepSeek',
	openrouter: 'OpenRouter'
};

export interface ModelOption {
	id: string;
	name: string;
	provider: ProviderType;
	group?: string;
}

export interface ProviderError {
	provider: ProviderType;
	error: string;
}

export interface FetchModelsResult {
	models: ModelOption[];
	errors: ProviderError[];
}
