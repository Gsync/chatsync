import { generateObject, generateText } from 'ai';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getConversation } from '$lib/server/services/conversation';
import {
	getUserRubric,
	addEvaluation,
	getMessageWithResponses
} from '$lib/server/services/evaluation';
import { resolveModel } from '$lib/server/services/models/resolveModel';
import { JudgeResultSchema } from '$lib/server/services/evaluation/schema';
import { extractJson } from '$lib/server/services/evaluation/extractJson';
import type { RequestHandler } from './$types';
import type { RubricCriterion } from '$lib/types/database';

function buildJudgePrompt(
	conversationHistory: { role: string; text: string }[],
	panes: { ref: string; modelId: string; content: string }[],
	rubric: RubricCriterion[]
): string {
	const historyText = conversationHistory
		.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
		.join('\n\n');

	const rubricText = rubric
		.map((c, i) => `${i + 1}. **${c.name}**: ${c.description}`)
		.join('\n');

	const responsesText = panes
		.map((p) => `### Response ${p.ref} (${p.modelId})\n${p.content}`)
		.join('\n\n');

	return `You are an impartial judge evaluating LLM responses. Score each response on the rubric below (1–5 per criterion) and rank them.

## Conversation History
${historyText}

## Responses to Evaluate
${responsesText}

## Rubric
${rubricText}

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
			return { ref, modelId: r.modelId, content: r.content };
		});

		// Load rubric
		const rubric = await getUserRubric(userId);

		// Resolve judge model
		const resolved = await resolveModel(judgeModelId, userId, requestId);
		if (!resolved.ok) return resolved.response;

		const { model, provider: judgeProvider, modelName: judgeModelName } = resolved;

		// Build prompt
		const judgePrompt = buildJudgePrompt(history, panes, rubric);
		const systemPrompt =
			'You are an impartial LLM response evaluator. Output only valid JSON matching the requested schema. No prose, no markdown fences.';

		// Abort signal
		const signal = request.signal;

		let judgeResult;

		// Try generateObject first; fall back to generateText + extractJson
		try {
			const result = await generateObject({
				model,
				schema: JudgeResultSchema,
				system: systemPrompt,
				prompt: judgePrompt,
				temperature: 0,
				abortSignal: signal
			});
			judgeResult = result.object;
		} catch {
			try {
				const result = await generateText({
					model,
					system: systemPrompt,
					prompt: judgePrompt,
					temperature: 0,
					abortSignal: signal
				});
				const parsed = JudgeResultSchema.safeParse(extractJson(result.text));
				if (!parsed.success) throw new Error('Judge output did not match schema');
				judgeResult = parsed.data;
			} catch {
				return apiFail(
					'UPSTREAM',
					"The judge model couldn't produce a valid evaluation — try a different judge.",
					{ status: 502, headers: { 'x-request-id': requestId }, requestId }
				);
			}
		}

		// Persist evaluation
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
			scores: evaluation.scores.map((s) => ({
				...s,
				modelId: paneModelIds.get(
					[...refToResponseId.entries()].find(([, v]) => v === s.assistantResponseId)?.[0] ?? ''
				)
			}))
		};

		return apiOk(responseWithIds, {
			status: 201,
			headers: { 'x-request-id': requestId },
			requestId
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
