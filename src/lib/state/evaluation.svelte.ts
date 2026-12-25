import { safeRequestJson } from '$lib/utils/apiClient';
import type { EvaluationWithScores } from '$lib/types/database';
import { DEFAULT_EVAL_LIMITS, type EvalLimits } from '$lib/utils/evaluationLimit';

type ContextCheck = { judgeContextUnknown?: boolean };

const CONTEXT_NOTE =
	"ChatSync couldn't check this model's context size. Make sure it's loaded in LM Studio with enough context for this chat.";

let latestRun = $state.raw<EvaluationWithScores | null>(null);
let activeRequest = $state.raw<AbortController | null>(null);
let evaluationError = $state<string | null>(null);
let contextUnknown = $state(false);
let drawerOpen = $state(false);
let evalLimits = $state.raw<EvalLimits>(DEFAULT_EVAL_LIMITS);

// Per-conversation judge model (hydrated from conversation.judgeModelId)
let conversationJudgeModelId = $state<string | null>(null);

export function getLatestRun(): EvaluationWithScores | null {
	return latestRun;
}

export function setLatestRun(run: EvaluationWithScores | null): void {
	latestRun = run;
}

export function isEvaluating(): boolean {
	return activeRequest !== null;
}

export function getEvaluationError(): string | null {
	return evaluationError;
}

export function getContextNote(): string | null {
	return contextUnknown ? CONTEXT_NOTE : null;
}

export function getConversationJudgeModelId(): string | null {
	return conversationJudgeModelId;
}

export function setConversationJudgeModelId(modelId: string | null): void {
	conversationJudgeModelId = modelId;
}

export function getEvalLimits(): EvalLimits {
	return evalLimits;
}

export function setEvalLimits(limits: EvalLimits): void {
	evalLimits = limits;
}

export function isDrawerOpen(): boolean {
	return drawerOpen;
}

export function openDrawer(): void {
	drawerOpen = true;
}

export function closeDrawer(): void {
	drawerOpen = false;
}

export function clearEvaluations(): void {
	cancelEvaluation();
	latestRun = null;
	evaluationError = null;
	contextUnknown = false;
	drawerOpen = false;
	conversationJudgeModelId = null;
}

export async function setConversationJudge(
	conversationId: string,
	modelId: string | null
): Promise<void> {
	conversationJudgeModelId = modelId;
	await safeRequestJson(`/api/conversations/${conversationId}`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ judgeModelId: modelId })
	});
}

export async function evaluateChat(input: {
	conversationId: string;
	messageId: string;
	judgeModelId: string;
}): Promise<{ ok: boolean; error?: string }> {
	if (activeRequest) return { ok: false, error: 'Already evaluating' };

	const { conversationId, messageId, judgeModelId } = input;
	const request = new AbortController();
	activeRequest = request;
	evaluationError = null;
	contextUnknown = false;

	const result = await safeRequestJson<EvaluationWithScores & ContextCheck>(
		`/api/conversations/${conversationId}/messages/${messageId}/evaluate`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ judgeModelId }),
			signal: request.signal
		}
	);
	if (request.signal.aborted) return { ok: false, error: 'Cancelled' };

	activeRequest = null;
	const check = result.ok ? result.data : (result.error.details as ContextCheck | undefined);
	contextUnknown = check?.judgeContextUnknown ?? false;
	if (!result.ok) {
		evaluationError = result.error.message;
		return { ok: false, error: evaluationError };
	}
	latestRun = result.data;
	return { ok: true };
}

export function cancelEvaluation(): void {
	activeRequest?.abort();
	activeRequest = null;
}
