import { env } from '$env/dynamic/private';
import { createOllama } from 'ai-sdk-ollama';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { getDecryptedKey } from '$lib/server/services/apiKeys';
import { apiFail } from '$lib/server/utils/api';
import type { LanguageModel } from 'ai';

async function checkOllamaReachable(baseUrl: string): Promise<void> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 800);
	try {
		const resp = await fetch(`${baseUrl}/api/tags`, { method: 'GET', signal: controller.signal });
		if (!resp.ok) throw new Error(`Ollama returned ${resp.status}`);
	} finally {
		clearTimeout(timer);
	}
}

async function checkLmStudioReachable(baseUrl: string): Promise<void> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 800);
	try {
		const resp = await fetch(`${baseUrl}/v1/models`, { method: 'GET', signal: controller.signal });
		if (!resp.ok) throw new Error(`LM Studio returned ${resp.status}`);
	} finally {
		clearTimeout(timer);
	}
}

function isConnectionError(error: unknown): boolean {
	if (!error || typeof error !== 'object') return false;
	const message =
		error instanceof Error
			? error.message
			: 'message' in error
				? String((error as { message?: unknown }).message)
				: '';
	const code = 'code' in error ? (error as { code?: unknown }).code : undefined;
	const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
	const causeCode =
		cause && typeof cause === 'object' && 'code' in cause
			? (cause as { code?: unknown }).code
			: undefined;
	return (
		code === 'ECONNREFUSED' ||
		causeCode === 'ECONNREFUSED' ||
		/fetch failed/i.test(message) ||
		/ECONNREFUSED/i.test(message)
	);
}

// ai-sdk-ollama has no settings for these. Without them, Ollama silently cuts what doesn't fit.
function refuseOverflow(body: RequestInit['body']): RequestInit['body'] {
	if (typeof body !== 'string') return body;
	return JSON.stringify({ ...JSON.parse(body), truncate: false, shift: false });
}

export type ResolveModelResult =
	| { ok: true; model: LanguageModel; provider: string; modelName: string }
	| { ok: false; response: Response };

export async function resolveModel(
	modelId: string,
	userId: string,
	{
		requestId,
		signal,
		think,
		contextSize,
		mustFit = contextSize !== undefined
	}: {
		requestId: string;
		signal: AbortSignal;
		think?: boolean;
		contextSize?: number;
		mustFit?: boolean;
	}
): Promise<ResolveModelResult> {
	const [provider, ...modelParts] = modelId.split(':');
	const modelName = modelParts.join(':');

	if (provider === 'ollama') {
		if (!env.OLLAMA_BASE_URL) {
			return {
				ok: false,
				response: apiFail('INTERNAL', 'Ollama not configured', {
					status: 500,
					headers: { 'x-request-id': requestId },
					requestId
				})
			};
		}
		try {
			await checkOllamaReachable(env.OLLAMA_BASE_URL);
		} catch (e) {
			const friendly = 'Ollama is not running. Start it (e.g. `ollama serve`) and try again.';
			return {
				ok: false,
				response: apiFail('UPSTREAM', friendly, {
					status: 503,
					headers: { 'x-request-id': requestId },
					requestId,
					details: isConnectionError(e)
						? { provider: 'ollama', baseUrl: env.OLLAMA_BASE_URL }
						: undefined
				})
			};
		}
		const ollama = createOllama({
			baseURL: env.OLLAMA_BASE_URL,
			// The Ollama provider does not forward the AI SDK's abort signal.
			fetch: (input, init) =>
				fetch(input, {
					...init,
					body: mustFit ? refuseOverflow(init?.body) : init?.body,
					signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal
				})
		});
		// By default, the provider hides up to three attempts and then makes up an empty object.
		const judgeSettings = contextSize
			? { options: { num_ctx: contextSize }, reliableObjectGeneration: false }
			: {};
		return {
			ok: true,
			model: ollama(modelName, { think, ...judgeSettings }),
			provider,
			modelName
		};
	}

	if (provider === 'lmstudio') {
		if (!env.LMSTUDIO_BASE_URL) {
			return {
				ok: false,
				response: apiFail('INTERNAL', 'LM Studio not configured', {
					status: 500,
					headers: { 'x-request-id': requestId },
					requestId
				})
			};
		}
		try {
			await checkLmStudioReachable(env.LMSTUDIO_BASE_URL);
		} catch (e) {
			const friendly = 'LM Studio is not running. Start it and load a model, then try again.';
			return {
				ok: false,
				response: apiFail('UPSTREAM', friendly, {
					status: 503,
					headers: { 'x-request-id': requestId },
					requestId,
					details: isConnectionError(e)
						? { provider: 'lmstudio', baseUrl: env.LMSTUDIO_BASE_URL }
						: undefined
				})
			};
		}
		const lmstudio = createOpenAI({
			baseURL: env.LMSTUDIO_BASE_URL + '/v1',
			apiKey: 'lm-studio'
		});
		return { ok: true, model: lmstudio(modelName), provider, modelName };
	}

	if (provider === 'deepseek') {
		const resolvedKey = (await getDecryptedKey(userId, 'deepseek')) || env.DEEPSEEK_API_KEY;
		if (!resolvedKey) {
			return {
				ok: false,
				response: apiFail('INTERNAL', 'DeepSeek not configured', {
					status: 500,
					headers: { 'x-request-id': requestId },
					requestId
				})
			};
		}
		const deepseek = createDeepSeek({ apiKey: resolvedKey });
		return { ok: true, model: deepseek(modelName), provider, modelName };
	}

	if (provider === 'openrouter') {
		const resolvedKey = (await getDecryptedKey(userId, 'openrouter')) || env.OPENROUTER_API_KEY;
		if (!resolvedKey) {
			return {
				ok: false,
				response: apiFail('INTERNAL', 'OpenRouter not configured', {
					status: 500,
					headers: { 'x-request-id': requestId },
					requestId
				})
			};
		}
		const openrouter = createOpenRouter({ apiKey: resolvedKey });
		return { ok: true, model: openrouter(modelName), provider, modelName };
	}

	if (provider === 'openai') {
		const resolvedKey = (await getDecryptedKey(userId, 'openai')) || env.OPENAI_API_KEY;
		if (!resolvedKey) {
			return {
				ok: false,
				response: apiFail('INTERNAL', 'OpenAI not configured', {
					status: 500,
					headers: { 'x-request-id': requestId },
					requestId
				})
			};
		}
		const openai = createOpenAI({ apiKey: resolvedKey });
		return { ok: true, model: openai(modelName), provider, modelName };
	}

	if (provider === 'google') {
		const resolvedKey = (await getDecryptedKey(userId, 'google')) || env.GOOGLE_API_KEY;
		if (!resolvedKey) {
			return {
				ok: false,
				response: apiFail('INTERNAL', 'Google Gemini not configured', {
					status: 500,
					headers: { 'x-request-id': requestId },
					requestId
				})
			};
		}
		const google = createGoogleGenerativeAI({ apiKey: resolvedKey });
		return { ok: true, model: google(modelName), provider, modelName };
	}

	return {
		ok: false,
		response: apiFail('BAD_REQUEST', `Unknown provider: ${provider}`, {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		})
	};
}
