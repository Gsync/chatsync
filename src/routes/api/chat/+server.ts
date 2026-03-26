import { env } from '$env/dynamic/private';
import { streamText, convertToModelMessages, type UIMessage } from 'ai';
import { createOllama } from 'ai-sdk-ollama';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { getDecryptedKey } from '$lib/server/services/apiKeys';
import { apiFail, getRequestId } from '$lib/server/utils/api';
import type { RequestHandler } from './$types';

function getErrorCode(value: unknown): string | undefined {
	if (!value || typeof value !== 'object') return undefined;
	if (!('code' in value)) return undefined;
	const code = (value as { code?: unknown }).code;
	return typeof code === 'string' ? code : undefined;
}

function isOllamaConnectionError(error: unknown): boolean {
	if (!error || typeof error !== 'object') return false;

	const message =
		error instanceof Error
			? error.message
			: 'message' in error
				? String((error as { message?: unknown }).message)
				: '';

	const code = getErrorCode(error);
	const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
	const causeCode = getErrorCode(cause);

	return (
		code === 'ECONNREFUSED' ||
		causeCode === 'ECONNREFUSED' ||
		/fetch failed/i.test(message) ||
		/ECONNREFUSED/i.test(message)
	);
}

function isLmStudioConnectionError(error: unknown): boolean {
	if (!error || typeof error !== 'object') return false;

	const message =
		error instanceof Error
			? error.message
			: 'message' in error
				? String((error as { message?: unknown }).message)
				: '';

	const code = getErrorCode(error);
	const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
	const causeCode = getErrorCode(cause);

	return (
		code === 'ECONNREFUSED' ||
		causeCode === 'ECONNREFUSED' ||
		/fetch failed/i.test(message) ||
		/ECONNREFUSED/i.test(message)
	);
}

async function checkLmStudioReachable(baseUrl: string): Promise<void> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 800);
	try {
		const resp = await fetch(`${baseUrl}/v1/models`, {
			method: 'GET',
			signal: controller.signal
		});
		if (!resp.ok) throw new Error(`LM Studio returned ${resp.status}`);
	} finally {
		clearTimeout(timer);
	}
}

async function checkOllamaReachable(baseUrl: string): Promise<void> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 800);
	try {
		const resp = await fetch(`${baseUrl}/api/tags`, {
			method: 'GET',
			signal: controller.signal
		});
		if (!resp.ok) throw new Error(`Ollama returned ${resp.status}`);
	} finally {
		clearTimeout(timer);
	}
}

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') {
		return apiFail('BAD_REQUEST', 'Invalid JSON body', {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}

	const { modelId, messages } = body as {
		modelId: string;
		messages: UIMessage[];
	};

	if (!modelId || !messages) {
		return apiFail('BAD_REQUEST', 'Missing modelId or messages', {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}

	const [provider, modelName] = modelId.split(':');

	let model;
	if (provider === 'ollama') {
		if (!env.OLLAMA_BASE_URL) {
			return apiFail('INTERNAL', 'Ollama not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		try {
			await checkOllamaReachable(env.OLLAMA_BASE_URL);
		} catch (e) {
			const friendly = 'Ollama is not running. Start it (e.g. `ollama serve`) and try again.';
			return apiFail('UPSTREAM', friendly, {
				status: 503,
				headers: { 'x-request-id': requestId },
				requestId,
				details: isOllamaConnectionError(e)
					? { provider: 'ollama', baseUrl: env.OLLAMA_BASE_URL }
					: undefined
			});
		}

		const ollama = createOllama({ baseURL: env.OLLAMA_BASE_URL });
		model = ollama(modelName);
	} else if (provider === 'lmstudio') {
		if (!env.LMSTUDIO_BASE_URL) {
			return apiFail('INTERNAL', 'LM Studio not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		try {
			await checkLmStudioReachable(env.LMSTUDIO_BASE_URL);
		} catch (e) {
			const friendly = 'LM Studio is not running. Start it and load a model, then try again.';
			return apiFail('UPSTREAM', friendly, {
				status: 503,
				headers: { 'x-request-id': requestId },
				requestId,
				details: isLmStudioConnectionError(e)
					? { provider: 'lmstudio', baseUrl: env.LMSTUDIO_BASE_URL }
					: undefined
			});
		}

		const lmstudio = createOpenAI({
			baseURL: env.LMSTUDIO_BASE_URL + '/v1',
			apiKey: 'lm-studio'
		});
		model = lmstudio(modelName);
	} else if (provider === 'deepseek') {
		const resolvedKey =
			(await getDecryptedKey(locals.user!.id, 'deepseek')) || env.DEEPSEEK_API_KEY;
		if (!resolvedKey) {
			return apiFail('INTERNAL', 'DeepSeek not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const deepseek = createDeepSeek({ apiKey: resolvedKey });
		model = deepseek(modelName);
	} else if (provider === 'openrouter') {
		const resolvedKey =
			(await getDecryptedKey(locals.user!.id, 'openrouter')) || env.OPENROUTER_API_KEY;
		if (!resolvedKey) {
			return apiFail('INTERNAL', 'OpenRouter not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const openrouter = createOpenRouter({ apiKey: resolvedKey });
		model = openrouter(modelName);
	} else if (provider === 'openai') {
		const resolvedKey = (await getDecryptedKey(locals.user!.id, 'openai')) || env.OPENAI_API_KEY;
		if (!resolvedKey) {
			return apiFail('INTERNAL', 'OpenAI not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const openai = createOpenAI({ apiKey: resolvedKey });
		model = openai(modelName);
	} else if (provider === 'google') {
		const resolvedKey = (await getDecryptedKey(locals.user!.id, 'google')) || env.GOOGLE_API_KEY;
		if (!resolvedKey) {
			return apiFail('INTERNAL', 'Google Gemini not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const google = createGoogleGenerativeAI({ apiKey: resolvedKey });
		model = google(modelName);
	} else {
		return apiFail('BAD_REQUEST', `Unknown provider: ${provider}`, {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}

	const startTime = Date.now();
	let ttftMs: number | null = null;

	try {
		const result = streamText({
			model,
			system: 'You are a helpful assistant. Always respond in English.',
			messages: await convertToModelMessages(messages),
			onChunk: () => {
				if (ttftMs === null) {
					ttftMs = Date.now() - startTime;
				}
			}
		});

		const response = result.toUIMessageStreamResponse({
			messageMetadata: ({ part }) => {
				if (part.type === 'start') {
					return { startTime };
				}
				if (part.type === 'finish') {
					return {
						inputTokens: part.totalUsage.inputTokens,
						outputTokens: part.totalUsage.outputTokens,
						ttftMs,
						totalLatencyMs: Date.now() - startTime
					};
				}
			}
		});
		response.headers.set('x-request-id', requestId);
		return response;
	} catch (e) {
		const friendly =
			provider === 'ollama' && isOllamaConnectionError(e)
				? 'Ollama is not running. Start it (e.g. `ollama serve`) and try again.'
				: provider === 'lmstudio' && isLmStudioConnectionError(e)
					? 'LM Studio is not running. Start it and load a model, then try again.'
					: 'The model request failed. Please try again.';
		return apiFail('UPSTREAM', friendly, {
			status: 502,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
