import { env } from '$env/dynamic/private';

const LOOKUP_TIMEOUT_MS = 3_000;

type OllamaModelDetails = { model_info?: Record<string, unknown> };
type LmStudioInstance = { id: string; config: { context_length: number } };
type LmStudioModels = { models: { key: string; loaded_instances: LmStudioInstance[] }[] };

function lookupSignal(signal: AbortSignal): AbortSignal {
	return AbortSignal.any([signal, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)]);
}

function findContextLength({ model_info = {} }: OllamaModelDetails): number | null {
	const entry = Object.entries(model_info).find(([key]) => key.endsWith('.context_length'));
	return typeof entry?.[1] === 'number' ? entry[1] : null;
}

export async function getOllamaMaxContext(
	modelName: string,
	signal: AbortSignal
): Promise<number | null> {
	try {
		const response = await fetch(`${env.OLLAMA_BASE_URL}/api/show`, {
			method: 'POST',
			body: JSON.stringify({ model: modelName }),
			signal: lookupSignal(signal)
		});
		return response.ok ? findContextLength(await response.json()) : null;
	} catch {
		// resolveModel reports an unreachable Ollama with its own message.
		return null;
	}
}

function findLoadedContext({ models }: LmStudioModels, modelName: string): number | null {
	const instance = models
		.flatMap((model) => model.loaded_instances)
		.find(({ id }) => id === modelName);
	if (instance) return instance.config.context_length;

	const loaded = models.find(({ key }) => key === modelName)?.loaded_instances ?? [];
	return loaded.length === 1 ? loaded[0].config.context_length : null;
}

export async function getLmStudioContext(
	modelName: string,
	signal: AbortSignal
): Promise<number | null> {
	try {
		const response = await fetch(`${env.LMSTUDIO_BASE_URL}/api/v1/models`, {
			signal: lookupSignal(signal)
		});
		return response.ok ? findLoadedContext(await response.json(), modelName) : null;
	} catch {
		// Versions before 0.4.0 don't have this endpoint, and some answer 200 with an error.
		return null;
	}
}
