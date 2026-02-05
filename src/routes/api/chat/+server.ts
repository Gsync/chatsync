import { OLLAMA_BASE_URL, DEEPSEEK_API_KEY } from '$env/static/private';
import { streamText, convertToModelMessages, type UIMessage } from 'ai';
import { createOllama } from 'ai-sdk-ollama';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { addAssistantResponse } from '$lib/server/services/conversation';
import { apiFail, getRequestId } from '$lib/server/utils/api';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const requestId = getRequestId({ request });
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') {
		return apiFail('BAD_REQUEST', 'Invalid JSON body', {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}

	const { modelId, messages, conversationId, userMessageId, messageId } = body as {
		modelId: string;
		messages: UIMessage[];
		conversationId?: string;
		userMessageId?: string;
		messageId?: string;
	};

	const resolvedUserMessageId = userMessageId ?? messageId;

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
		if (!OLLAMA_BASE_URL) {
			return apiFail('INTERNAL', 'Ollama not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const ollama = createOllama({ baseURL: OLLAMA_BASE_URL });
		model = ollama(modelName);
	} else if (provider === 'deepseek') {
		if (!DEEPSEEK_API_KEY) {
			return apiFail('INTERNAL', 'DeepSeek not configured', {
				status: 500,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}
		const deepseek = createDeepSeek({ apiKey: DEEPSEEK_API_KEY });
		model = deepseek(modelName);
	} else {
		return apiFail('BAD_REQUEST', `Unknown provider: ${provider}`, {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}

	const startTime = Date.now();
	let ttftMs: number | null = null;

	const result = streamText({
		model,
		system: 'You are a helpful assistant. Always respond in English.',
		messages: await convertToModelMessages(messages),
		onChunk: () => {
			if (ttftMs === null) {
				ttftMs = Date.now() - startTime;
			}
		},
		onFinish: async ({ usage, finishReason, text }) => {
			// Only save if we have conversation context (check for non-empty strings)
			if (
				conversationId &&
				conversationId !== '' &&
				resolvedUserMessageId &&
				resolvedUserMessageId !== ''
			) {
				const inputTokens = usage?.inputTokens ?? null;
				const outputTokens = usage?.outputTokens ?? null;
				await addAssistantResponse({
					messageId: resolvedUserMessageId,
					conversationId,
					content: [{ type: 'text', text }],
					modelId,
					provider,
					modelName,
					inputTokens,
					outputTokens,
					totalTokens:
						inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null,
					ttftMs,
					totalLatencyMs: Date.now() - startTime,
					finishReason: finishReason ?? null
				});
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
};
