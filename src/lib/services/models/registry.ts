import type { IModelProvider } from './base';
import { OllamaProvider } from './providers/ollama';
import { DeepseekProvider } from './providers/deepseek';
import { OpenRouterProvider } from './providers/openrouter';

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

	getAvailable(): IModelProvider[] {
		return this.providers.filter((p) => p.isAvailable());
	}
}

export const registry = new ModelProviderRegistry();

registry.register(new OllamaProvider());
registry.register(new DeepseekProvider());
registry.register(new OpenRouterProvider());
