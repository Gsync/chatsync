import { streamText, convertToModelMessages, type UIMessage } from 'ai';
import { apiFail, getRequestId } from '$lib/server/utils/api';
import { resolveModel } from '$lib/server/services/models/resolveModel';
import type { RequestHandler } from './$types';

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

	const resolved = await resolveModel(modelId, locals.user!.id, requestId);
	if (!resolved.ok) return resolved.response;

	const { model, provider } = resolved;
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
		const isOllamaConn =
			provider === 'ollama' &&
			/ECONNREFUSED|fetch failed/i.test(e instanceof Error ? e.message : String(e));
		const isLmStudioConn =
			provider === 'lmstudio' &&
			/ECONNREFUSED|fetch failed/i.test(e instanceof Error ? e.message : String(e));

		const friendly = isOllamaConn
			? 'Ollama is not running. Start it (e.g. `ollama serve`) and try again.'
			: isLmStudioConn
				? 'LM Studio is not running. Start it and load a model, then try again.'
				: 'The model request failed. Please try again.';

		return apiFail('UPSTREAM', friendly, {
			status: 502,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
