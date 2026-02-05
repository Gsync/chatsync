export type ProviderType = 'ollama' | 'deepseek';

export interface ModelOption {
	id: string;
	name: string;
	provider: ProviderType;
}

export interface ProviderError {
	provider: ProviderType;
	error: string;
}

export interface FetchModelsResult {
	models: ModelOption[];
	errors: ProviderError[];
}
