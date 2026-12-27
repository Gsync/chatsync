import { generateObject, generateText, type LanguageModel } from 'ai';
import type { ZodType } from 'zod';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getConversation } from '$lib/server/services/conversation';
import { getEvalLimits, getUserRubric, addEvaluation } from '$lib/server/services/evaluation';
import {
	assignRefs,
	buildJudgePrompt,
	buildTurns
} from '$lib/server/services/evaluation/judgeInput';
import { fitJudge } from '$lib/server/services/evaluation/judgeFit';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { isPromptTooLongError } from '$lib/server/services/evaluation/promptTooLong';
import { findDuplicateName } from '$lib/server/services/evaluation/rubric';
import { resolveModel } from '$lib/server/services/models/resolveModel';
import { rankRun } from '$lib/server/services/evaluation/scoring';
import { buildJudgeResultSchema, type JudgeResult } from '$lib/server/services/evaluation/schema';
import { extractJson } from '$lib/server/services/evaluation/extractJson';
import type { RequestHandler } from './$types';

const JUDGE_TIMEOUT_MS = 3 * 60 * 1000;

async function runJudge({
	schema,
	...options
}: {
	model: LanguageModel;
	prompt: string;
	schema: ZodType<JudgeResult>;
	maxOutputTokens: number;
	abortSignal: AbortSignal;
}): Promise<JudgeResult | null> {
	const input = {
		...options,
		system:
			'You are an impartial LLM response evaluator. Output only valid JSON matching the requested schema. No prose, no markdown fences.',
		temperature: 0
	};

	try {
		const result = await generateObject({ ...input, schema });
		return result.object;
	} catch (error) {
		options.abortSignal.throwIfAborted();
		if (isPromptTooLongError(error)) throw error;
	}

	try {
		const result = await generateText(input);
		return schema.safeParse(extractJson(result.text)).data ?? null;
	} catch (error) {
		options.abortSignal.throwIfAborted();
		if (isPromptTooLongError(error)) throw error;
		return null;
	}
}

function evaluationResponse({
	requestId,
	details,
	generation,
	evaluate
}: {
	requestId: string;
	details: { judgeContextUnknown: true } | undefined;
	generation: AbortController;
	evaluate: () => Promise<Response>;
}): Response {
	// Return a reader before inference so SvelteKit can cancel it on disconnect.
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const result = await evaluate().catch((error: unknown) => {
				if (generation.signal.aborted) return;
				if (error instanceof DOMException && error.name === 'TimeoutError') {
					return apiFail(
						'UPSTREAM',
						'The judge model took too long. Try a smaller or faster model.',
						{ requestId, details }
					);
				}
				console.error(`[${requestId}] Evaluation failed: ${summarizeError(error)}`);
				if (isPromptTooLongError(error)) {
					return apiFail('UPSTREAM', 'This chat is too long for this judge', {
						requestId,
						details
					});
				}
				return apiFail('INTERNAL', 'Evaluation failed', { requestId, details });
			});
			if (!result) return;
			const bytes = new Uint8Array(await result.arrayBuffer());
			if (generation.signal.aborted) return;
			controller.enqueue(bytes);
			controller.close();
		},
		cancel() {
			generation.abort();
		}
	});
	return new Response(body, {
		headers: { 'content-type': 'application/json', 'x-request-id': requestId }
	});
}

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const userId = locals.user!.id;

	try {
		const body = await request.json().catch(() => null);
		if (!body || typeof body !== 'object' || !body.judgeModelId) {
			return apiFail('BAD_REQUEST', 'Missing judgeModelId', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const { judgeModelId } = body as { judgeModelId: string };

		const rubric = await getUserRubric(userId);
		const duplicate = findDuplicateName(rubric);
		if (duplicate) {
			return apiFail(
				'BAD_REQUEST',
				`Your rubric has two criteria named "${duplicate}". Rename one in Settings.`,
				{ status: 400, headers: { 'x-request-id': requestId }, requestId }
			);
		}

		// Auth + ownership
		const conversation = await getConversation(params.id, userId);
		if (!conversation) {
			return apiFail('NOT_FOUND', 'Conversation not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const messageIndex = conversation.messages.findIndex((m) => m.id === params.messageId);
		if (messageIndex === -1) {
			return apiFail('NOT_FOUND', 'Message not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const panes = assignRefs(conversation.messages[messageIndex].assistantResponses);
		if (panes.length < 2) {
			return apiFail('BAD_REQUEST', 'Evaluation requires at least 2 pane responses', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const turns = buildTurns(
			conversation.messages.slice(0, messageIndex + 1),
			new Map(panes.map(({ ref, response }) => [response.modelId, ref]))
		);

		const systemInstructions = conversation.systemPrompt;
		const prompt = buildJudgePrompt({ systemInstructions, turns, rubric });
		const promptWithoutTurns = buildJudgePrompt({ systemInstructions, turns: [], rubric });

		const schema = buildJudgeResultSchema(
			panes.map(({ ref }) => ref),
			rubric
		);

		const limits = await getEvalLimits(userId);
		const generation = new AbortController();
		const signal = AbortSignal.any([
			request.signal,
			generation.signal,
			AbortSignal.timeout(JUDGE_TIMEOUT_MS)
		]);
		const fit = await fitJudge({ prompt, promptWithoutTurns, judgeModelId, limits, signal });
		if (!fit.ok) {
			return apiFail('BAD_REQUEST', fit.message, {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		// Ollama thinks by default, which can push a judge past JUDGE_TIMEOUT_MS.
		const resolved = await resolveModel(judgeModelId, userId, {
			requestId,
			signal,
			think: false,
			contextSize: fit.contextSize
		});
		if (!resolved.ok) return resolved.response;

		const { model, provider: judgeProvider, modelName: judgeModelName } = resolved;

		const details = fit.contextUnknown ? { judgeContextUnknown: true as const } : undefined;

		const evaluate = async (): Promise<Response> => {
			const judgeResult = await runJudge({
				model,
				prompt,
				schema,
				maxOutputTokens: fit.maxOutputTokens,
				abortSignal: signal
			});
			signal.throwIfAborted();
			if (!judgeResult) {
				return apiFail(
					'UPSTREAM',
					"The judge model couldn't produce a valid evaluation — try a different judge.",
					{ requestId, details }
				);
			}

			const evaluation = await addEvaluation({
				messageId: params.messageId,
				conversationId: params.id,
				judge: { modelId: judgeModelId, provider: judgeProvider, name: judgeModelName },
				rubric,
				result: judgeResult,
				ranking: rankRun(judgeResult, rubric, panes),
				panes
			});

			// Map refs back to real response IDs in the result
			const responseWithIds = {
				...evaluation,
				...details,
				scores: evaluation.scores.map((s) => {
					const response = panes.find((p) => p.response.id === s.assistantResponseId)?.response;
					return {
						...s,
						assistantResponse: {
							modelId: response?.modelId,
							modelName: response?.modelName,
							provider: response?.provider,
							createdAt: response?.createdAt,
							ttftMs: response?.ttftMs,
							totalLatencyMs: response?.totalLatencyMs,
							outputTokens: response?.outputTokens
						}
					};
				})
			};

			return apiOk(responseWithIds, { requestId });
		};

		return evaluationResponse({ requestId, details, generation, evaluate });
	} catch (e) {
		console.error(`[${requestId}] Evaluation failed: ${summarizeError(e)}`);
		return apiFail('INTERNAL', 'Evaluation failed', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
