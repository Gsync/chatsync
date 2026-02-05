export type ProviderType = 'ollama' | 'deepseek' | 'openrouter';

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
