import { streamText, type TextStreamPart, type ToolSet } from 'ai';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { createModel, type CreateModelResult } from '$lib/server/services/models/resolveModel';
import { PROVIDER_DISPLAY_NAMES, type ProviderType } from '$lib/types/models';
import type { RunErrorCause } from '$lib/utils/run';
import { describeModelFailure, describeRunError } from './errors';

const TOTAL_MS = 10 * 60_000;
const NOT_FINISHED = "The request took too long. The reply wasn't finished after 10 minutes.";
const ENDED_EARLY = 'The reply ended early';

export type ReplyRequest = {
	userId: string;
	modelId: string;
	modelName: string;
	systemPrompt: string;
	userMessage: string;
	temperature: number | null;
	signal: AbortSignal;
	// Called just before the request. False means that nothing must be sent.
	onSend: () => Promise<boolean>;
};
export type FinishedReply = {
	reply: string;
	finishReason: string;
	reportedModelId: string | null;
	isTemperatureIgnored: boolean;
	ttftMs: number | null;
	totalLatencyMs: number;
	inputTokens: number | null;
	outputTokens: number | null;
};
export type ReplyOutcome =
	| ({ status: 'done' } & FinishedReply)
	| {
			status: 'error';
			cause: RunErrorCause;
			message: string;
			// Null if nothing was sent to the provider.
			totalLatencyMs: number | null;
	  }
	| { status: 'canceled' };

type StreamPart = TextStreamPart<ToolSet>;
type FinishPart = Extract<StreamPart, { type: 'finish' }>;
type RawDetails = { modelId: string | null; isBlocked: boolean; failure: unknown };

// Silence needs no timer: Node's fetch gives up after 5 minutes without data.
function startTimeLimit() {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TOTAL_MS);
	return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

// What the AI SDK leaves out: the reported model, a prompt that Gemini blocked before replying, and
// an OpenAI reply that failed after it had started.
function readRaw(raw: unknown): RawDetails {
	const fields = (raw ?? {}) as Record<string, unknown>;
	const response = (fields.response ?? {}) as { model?: unknown; error?: unknown };
	const feedback = (fields.promptFeedback ?? {}) as { blockReason?: unknown };
	const isFailed = fields.type === 'response.failed';
	const names = [fields.model, response.model, fields.modelVersion];
	return {
		modelId: names.find((name) => typeof name === 'string') ?? null,
		isBlocked: Boolean(feedback.blockReason),
		// OpenAI documents its `error` event without the nesting that the SDK expects.
		failure: fields.type === 'error' ? fields : isFailed ? response.error : undefined
	};
}

// Most SDKs send this finish when a stream closes halfway.
function isEndedEarly({ finishReason, rawFinishReason }: FinishPart): boolean {
	return finishReason === 'other' && rawFinishReason === undefined;
}

async function readReply(
	stream: AsyncIterable<StreamPart>,
	startTime: number
): Promise<FinishedReply> {
	let reply = '';
	let ttftMs: number | null = null;
	let isTemperatureIgnored = false;
	let reportedModelId: string | null = null;
	let isBlocked = false;
	let finish: FinishPart | undefined;

	for await (const part of stream) {
		switch (part.type) {
			case 'text-delta':
				reply += part.text;
				ttftMs ??= Date.now() - startTime;
				break;
			case 'reasoning-delta':
				ttftMs ??= Date.now() - startTime;
				break;
			case 'start-step':
				isTemperatureIgnored = part.warnings.some(
					(warning) => warning.type === 'unsupported' && warning.feature === 'temperature'
				);
				break;
			case 'raw': {
				const details = readRaw(part.rawValue);
				if (details.failure) throw details.failure;
				reportedModelId ??= details.modelId;
				isBlocked ||= details.isBlocked;
				break;
			}
			case 'error':
				throw part.error;
			case 'finish':
				finish = part;
		}
	}

	if (!finish || finish.finishReason === 'error') throw new Error(ENDED_EARLY);
	// A blocked Gemini prompt looks like a stream that closed halfway.
	if (!isBlocked && isEndedEarly(finish)) throw new Error(ENDED_EARLY);
	return {
		reply,
		finishReason: isBlocked ? 'content-filter' : finish.finishReason,
		reportedModelId,
		isTemperatureIgnored,
		ttftMs,
		totalLatencyMs: Date.now() - startTime,
		inputTokens: finish.totalUsage.inputTokens ?? null,
		outputTokens: finish.totalUsage.outputTokens ?? null
	};
}

// Null means that the saved API key can't be read or decrypted.
async function setUpModel(
	{ modelId, userId }: ReplyRequest,
	signal: AbortSignal
): Promise<CreateModelResult | null> {
	try {
		return await createModel(modelId, userId, { signal, mustFit: true });
	} catch (error) {
		console.error(`Model setup failed: ${summarizeError(error)}`);
		return null;
	}
}

async function requestReply(request: ReplyRequest, timeLimit: AbortSignal): Promise<ReplyOutcome> {
	const { modelId, modelName, systemPrompt, userMessage, temperature } = request;
	const [provider] = modelId.split(':');
	const providerName = PROVIDER_DISPLAY_NAMES[provider as ProviderType] ?? provider;
	const signal = AbortSignal.any([request.signal, timeLimit]);

	const created = await setUpModel(request, signal);
	if (!created) {
		const message = `The API key for ${providerName} couldn't be read. Save it again in Settings, then start a new run.`;
		return { status: 'error', cause: 'key', message, totalLatencyMs: null };
	}
	if (!created.ok) {
		const description = describeModelFailure(created.failure, { providerName, modelName });
		return { status: 'error', ...description, totalLatencyMs: null };
	}
	// Outside the try, so a database error ends the run instead of counting as a failed request.
	if (!(await request.onSend())) return { status: 'canceled' };

	const startTime = Date.now();
	try {
		const { fullStream } = streamText({
			model: created.model,
			system: systemPrompt || undefined,
			prompt: userMessage,
			temperature: temperature ?? undefined,
			maxRetries: 0,
			includeRawChunks: true,
			abortSignal: signal,
			// The default handler logs the whole request, including the prompt and message.
			onError: ({ error }) => console.error(`Reply failed: ${summarizeError(error)}`)
		});
		return { status: 'done', ...(await readReply(fullStream, startTime)) };
	} catch (error) {
		if (request.signal.aborted) return { status: 'canceled' };
		const totalLatencyMs = Date.now() - startTime;
		if (timeLimit.aborted) {
			return { status: 'error', cause: 'slow', message: NOT_FINISHED, totalLatencyMs };
		}
		const description = describeRunError(error, { providerName, modelName, temperature });
		return { status: 'error', ...description, totalLatencyMs };
	}
}

export async function generateReply(request: ReplyRequest): Promise<ReplyOutcome> {
	const timeLimit = startTimeLimit();
	try {
		return await requestReply(request, timeLimit.signal);
	} finally {
		timeLimit.clear();
	}
}
