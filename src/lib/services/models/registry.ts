import type { ProviderType } from '$lib/types/models';
import type { IModelProvider } from './base';
import { OllamaProvider } from './providers/ollama';
import { DeepseekProvider } from './providers/deepseek';
import { OpenRouterProvider } from './providers/openrouter';
import { LmStudioProvider } from './providers/lmstudio';
import { GoogleProvider } from './providers/google';
import { OpenaiProvider } from './providers/openai';

class ModelProviderRegistry {
	private providers: IModelProvider[] = [];

	register(provider: IModelProvider): void {
		if (!this.providers.some((p) => p.type === provider.type)) {
			this.providers.push(provider);
		}
	}

	getAll(): IModelProvider[] {
		return this.providers;
	}

	getKeyBasedProviders(): IModelProvider[] {
		return this.providers.filter((p) => p.requiresApiKey);
	}

	getAvailable(userKeys?: Map<ProviderType, string>): IModelProvider[] {
		return this.providers.filter((p) => p.isAvailable(userKeys?.get(p.type)));
	}
}

export const registry = new ModelProviderRegistry();

registry.register(new OllamaProvider());
registry.register(new LmStudioProvider());
registry.register(new OpenaiProvider());
registry.register(new GoogleProvider());
registry.register(new DeepseekProvider());
registry.register(new OpenRouterProvider());
