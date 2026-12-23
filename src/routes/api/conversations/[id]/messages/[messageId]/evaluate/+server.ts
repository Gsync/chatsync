import { generateObject, generateText, type LanguageModel } from 'ai';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getConversation } from '$lib/server/services/conversation';
import {
	getUserRubric,
	addEvaluation,
	getMessageWithResponses
} from '$lib/server/services/evaluation';
import { resolveModel } from '$lib/server/services/models/resolveModel';
import { JudgeResultSchema, type JudgeResult } from '$lib/server/services/evaluation/schema';
import { extractJson } from '$lib/server/services/evaluation/extractJson';
import type { RequestHandler } from './$types';
import type { RubricCriterion } from '$lib/types/database';

const JUDGE_TIMEOUT_MS = 3 * 60 * 1000;

function buildJudgePrompt(
	conversationHistory: { role: string; text: string }[],
	panes: { ref: string; content: string }[],
	rubric: RubricCriterion[]
): string {
	const historyText = conversationHistory
		.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
		.join('\n\n');

	const rubricText = rubric
		.map((c, i) => `${i + 1}. **${c.name}**: ${c.description}`)
		.join('\n');

	const responsesText = panes
		.map((p) => `### Response ${p.ref}\n${p.content}`)
		.join('\n\n');

	return `You are an impartial judge evaluating LLM responses. Score each response on the rubric below (1–5 per criterion) and rank them.

## Conversation History
${historyText}

## Responses to Evaluate
${responsesText}

## Rubric
${rubricText}

In every justification, summary and verdict, refer to responses in full as "Response A", "Response B" and so on, never as a bare letter.

Respond with ONLY a JSON object matching this exact shape:
{
  "evaluations": [
    {
      "responseRef": "A",
      "criteria": [{ "criterion": "Correctness", "score": 4, "justification": "..." }],
      "overall": 4,
      "summary": "..."
    }
  ],
  "ranking": [{ "responseRef": "A", "rank": 1 }],
  "verdict": "One or two sentence overall comparison."
}`;
}

async function runJudge(options: {
	model: LanguageModel;
	prompt: string;
	abortSignal: AbortSignal;
}): Promise<JudgeResult | null> {
	const input = {
		...options,
		system: 'You are an impartial LLM response evaluator. Output only valid JSON matching the requested schema. No prose, no markdown fences.',
		temperature: 0
	};

	try {
		const result = await generateObject({ ...input, schema: JudgeResultSchema });
		return result.object;
	} catch {
		options.abortSignal.throwIfAborted();
	}

	try {
		const result = await generateText(input);
		return JudgeResultSchema.safeParse(extractJson(result.text)).data ?? null;
	} catch {
		options.abortSignal.throwIfAborted();
		return null;
	}
}

function scoresEveryPane({ evaluations }: JudgeResult, panes: { ref: string }[]): boolean {
	return panes.every(({ ref }) => evaluations.some((e) => e.responseRef === ref));
}

function evaluationResponse(
	requestId: string,
	generation: AbortController,
	evaluate: () => Promise<Response>
): Response {
	// Return a reader before inference so SvelteKit can cancel it on disconnect.
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const result = await evaluate().catch((error: unknown) => {
				if (generation.signal.aborted) return;
				if (error instanceof DOMException && error.name === 'TimeoutError') {
					return apiFail(
						'UPSTREAM',
						'The judge model took too long. Try a smaller or faster model.',
						{ requestId }
					);
				}
				console.error(`[${requestId}] Evaluation failed:`, error);
				return apiFail('INTERNAL', 'Evaluation failed', { requestId });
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

		// Auth + ownership
		const conversation = await getConversation(params.id, userId);
		if (!conversation) {
			return apiFail('NOT_FOUND', 'Conversation not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		// Load turn responses
		const turn = await getMessageWithResponses(params.messageId, params.id);
		if (!turn) {
			return apiFail('NOT_FOUND', 'Message not found', {
				status: 404,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		if (turn.responses.length < 2) {
			return apiFail('BAD_REQUEST', 'Evaluation requires at least 2 pane responses', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const emptyResponse = turn.responses.find((r) => !r.content.trim());
		if (emptyResponse) {
			return apiFail('BAD_REQUEST', 'All pane responses must be non-empty', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		// Build conversation history up to this turn
		const msgIdx = conversation.messages.findIndex((m) => m.id === params.messageId);
		const priorMessages = conversation.messages.slice(0, msgIdx + 1);
		const history: { role: string; text: string }[] = [];
		for (const msg of priorMessages) {
			const text = msg.content
				.filter((b): b is { type: 'text'; text: string } => b.type === 'text')
				.map((b) => b.text)
				.join('\n');
			history.push({ role: msg.role, text });
		}

		// Assign opaque refs
		const refs = ['A', 'B', 'C', 'D', 'E'];
		const refToResponseId = new Map<string, string>();
		const paneModelIds = new Map<string, string>();
		const panes = turn.responses.map((r, i) => {
			const ref = refs[i];
			refToResponseId.set(ref, r.id);
			paneModelIds.set(ref, r.modelId);
			return { ref, content: r.content };
		});

		// Load rubric
		const rubric = await getUserRubric(userId);

		// Resolve judge model
		const generation = new AbortController();
		const signal = AbortSignal.any([
			request.signal,
			generation.signal,
			AbortSignal.timeout(JUDGE_TIMEOUT_MS)
		]);
		// Ollama thinks by default, which can push a judge past JUDGE_TIMEOUT_MS.
		const resolved = await resolveModel(judgeModelId, userId, { requestId, signal, think: false });
		if (!resolved.ok) return resolved.response;

		const { model, provider: judgeProvider, modelName: judgeModelName } = resolved;

		return evaluationResponse(requestId, generation, async () => {
			const judgeResult = await runJudge({
				model,
				prompt: buildJudgePrompt(history, panes, rubric),
				abortSignal: signal
			});
			signal.throwIfAborted();
			if (!judgeResult || !scoresEveryPane(judgeResult, panes)) {
				return apiFail(
					'UPSTREAM',
					"The judge model couldn't produce a valid evaluation — try a different judge.",
					{ requestId }
				);
			}

			const evaluation = await addEvaluation(
				params.messageId,
				params.id,
				judgeModelId,
				judgeProvider,
				judgeModelName,
				rubric,
				judgeResult,
				refToResponseId,
				paneModelIds
			);

			// Map refs back to real response IDs in the result
			const responseWithIds = {
				...evaluation,
				scores: evaluation.scores.map((s) => {
					const response = turn.responses.find((r) => r.id === s.assistantResponseId);
					return {
						...s,
						assistantResponse: {
							modelName: response?.modelName,
							provider: response?.provider,
							createdAt: response?.createdAt,
							ttftMs: response?.ttftMs,
							totalLatencyMs: response?.totalLatencyMs,
							outputTokens: response?.outputTokens
						},
						modelId: paneModelIds.get(
							[...refToResponseId.entries()].find(([, v]) => v === s.assistantResponseId)?.[0] ?? ''
						)
					};
				})
			};

			return apiOk(responseWithIds, { requestId });
		});
	} catch (e) {
		console.error(`[${requestId}] Evaluation failed:`, e);
		return apiFail('INTERNAL', 'Evaluation failed', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
