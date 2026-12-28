import { streamText, convertToModelMessages, type CallWarning, type UIMessage } from 'ai';
import { apiFail, getRequestId } from '$lib/server/utils/api';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { describeReplyError } from '$lib/server/services/models/replyError';
import { resolveModel } from '$lib/server/services/models/resolveModel';
import { DEFAULT_SYSTEM_PROMPT, parseChatSettings } from '$lib/utils/chatSettings';
import type { RequestHandler } from './$types';

function cancelOnDisconnect(response: Response, generation: AbortController): Response {
	// After the POST body is read, SvelteKit cancels the response reader on disconnect.
	const reader = response.body!.getReader();
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const { done, value } = await reader.read();
			if (done) controller.close();
			else controller.enqueue(value);
		},
		cancel(reason) {
			generation.abort();
			return reader.cancel(reason);
		}
	});
	return new Response(body, response);
}

function isTemperatureDropped(warnings: CallWarning[]): boolean {
	return warnings.some((w) => w.type === 'unsupported' && w.feature === 'temperature');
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

	const { modelId, messages, usesVariables } = body as {
		modelId: string;
		messages: UIMessage[];
		usesVariables?: boolean;
	};

	if (!modelId || !messages) {
		return apiFail('BAD_REQUEST', 'Missing modelId or messages', {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}

	const parsed = parseChatSettings(body);
	if (!parsed.ok) {
		return apiFail('BAD_REQUEST', parsed.message, {
			status: 400,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
	const { systemPrompt, temperature } = parsed.settings;

	const generation = new AbortController();
	const signal = AbortSignal.any([request.signal, generation.signal]);
	const resolved = await resolveModel(modelId, locals.user!.id, {
		requestId,
		signal,
		mustFit: systemPrompt !== DEFAULT_SYSTEM_PROMPT || usesVariables === true
	});
	if (!resolved.ok) return resolved.response;

	const { model, provider } = resolved;
	const startTime = Date.now();
	let ttftMs: number | null = null;

	try {
		const result = streamText({
			model,
			abortSignal: signal,
			system: systemPrompt || undefined,
			temperature: temperature ?? undefined,
			messages: await convertToModelMessages(messages),
			onChunk: () => {
				if (ttftMs === null) {
					ttftMs = Date.now() - startTime;
				}
			},
			// The default handler logs the whole request, including the prompt and messages.
			onError: ({ error }) => {
				console.error(`[${requestId}] Reply failed: ${summarizeError(error)}`);
			}
		});

		const response = result.toUIMessageStreamResponse({
			onError: (error) => describeReplyError(error, temperature),
			messageMetadata: ({ part }) => {
				if (part.type === 'start') {
					return { startTime };
				}
				if (part.type === 'start-step' && isTemperatureDropped(part.warnings)) {
					return { isTemperatureDropped: true };
				}
				if (part.type === 'finish') {
					return {
						inputTokens: part.totalUsage.inputTokens,
						outputTokens: part.totalUsage.outputTokens,
						ttftMs,
						totalLatencyMs: Date.now() - startTime,
						finishReason: part.finishReason
					};
				}
			}
		});
		response.headers.set('x-request-id', requestId);
		return cancelOnDisconnect(response, generation);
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
