import { OLLAMA_BASE_URL, DEEPSEEK_API_KEY } from '$env/static/private';
import { streamText, convertToModelMessages, type UIMessage } from 'ai';
import { createOllama } from 'ai-sdk-ollama';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { addAssistantResponse } from '$lib/server/services/conversation';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const body = await request.json();

	const { modelId, messages, conversationId, userMessageId } = body as {
		modelId: string;
		messages: UIMessage[];
		conversationId?: string;
		userMessageId?: string;
	};

	if (!modelId || !messages) {
		return new Response('Missing modelId or messages', { status: 400 });
	}

	const [provider, modelName] = modelId.split(':');

	let model;
	if (provider === 'ollama') {
		if (!OLLAMA_BASE_URL) {
			return new Response('Ollama not configured', { status: 500 });
		}
		const ollama = createOllama({ baseURL: OLLAMA_BASE_URL });
		model = ollama(modelName);
	} else if (provider === 'deepseek') {
		if (!DEEPSEEK_API_KEY) {
			return new Response('DeepSeek not configured', { status: 500 });
		}
		const deepseek = createDeepSeek({ apiKey: DEEPSEEK_API_KEY });
		model = deepseek(modelName);
	} else {
		return new Response(`Unknown provider: ${provider}`, { status: 400 });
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
			if (conversationId && conversationId !== '' && userMessageId && userMessageId !== '') {
				const inputTokens = usage?.inputTokens ?? null;
				const outputTokens = usage?.outputTokens ?? null;
				await addAssistantResponse({
					messageId: userMessageId,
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

	return result.toUIMessageStreamResponse({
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
};
