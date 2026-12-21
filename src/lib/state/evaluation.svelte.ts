import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { safeRequestJson, ApiClientError } from '$lib/utils/apiClient';
import type { EvaluationWithScores } from '$lib/types/database';

export type EvaluationResult = EvaluationWithScores & {
	messageId: string;
};

// Latest evaluation per user message turn (keyed by DB messageId)
const evaluationsByTurn = new SvelteMap<string, EvaluationResult>();

// In-flight evaluations
const evaluatingTurns = new SvelteSet<string>();

// Per-conversation judge model (hydrated from conversation.judgeModelId)
let conversationJudgeModelId = $state<string | null>(null);

// Per-turn abort controllers
const abortControllers = new Map<string, AbortController>();

// Drawer state
let drawerMessageId = $state<string | null>(null);

export function getEvaluation(messageId: string): EvaluationResult | null {
	return evaluationsByTurn.get(messageId) ?? null;
}

export function isEvaluating(messageId: string): boolean {
	return evaluatingTurns.has(messageId);
}

export function getConversationJudgeModelId(): string | null {
	return conversationJudgeModelId;
}

export function setConversationJudgeModelId(modelId: string | null): void {
	conversationJudgeModelId = modelId;
}

export function getDrawerMessageId(): string | null {
	return drawerMessageId;
}

export function openDrawer(messageId: string): void {
	drawerMessageId = messageId;
}

export function closeDrawer(): void {
	drawerMessageId = null;
}

export function hydrateTurnEvaluations(
	turns: { messageId: string; evaluation: EvaluationWithScores | null | undefined }[]
): void {
	for (const { messageId, evaluation } of turns) {
		if (evaluation) {
			evaluationsByTurn.set(messageId, { ...evaluation, messageId });
		}
	}
}

export function clearEvaluations(): void {
	evaluationsByTurn.clear();
	evaluatingTurns.clear();
	drawerMessageId = null;
	conversationJudgeModelId = null;
	for (const ctrl of abortControllers.values()) ctrl.abort();
	abortControllers.clear();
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

export async function evaluateTurn(
	conversationId: string,
	messageId: string,
	judgeModelId: string
): Promise<{ ok: boolean; error?: string }> {
	if (evaluatingTurns.has(messageId)) return { ok: false, error: 'Already evaluating' };

	const ctrl = new AbortController();
	abortControllers.set(messageId, ctrl);
	evaluatingTurns.add(messageId);

	try {
		const result = await safeRequestJson<EvaluationWithScores>(
			`/api/conversations/${conversationId}/messages/${messageId}/evaluate`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ judgeModelId }),
				signal: ctrl.signal
			}
		);

		if (ctrl.signal.aborted) return { ok: false, error: 'Cancelled' };
		if (result.ok) {
			evaluationsByTurn.set(messageId, { ...result.data, messageId });
			return { ok: true };
		} else {
			if (result.error instanceof ApiClientError && result.error.isAbortError) {
				return { ok: false, error: 'Cancelled' };
			}
			return { ok: false, error: result.error?.message ?? 'Evaluation failed' };
		}
	} catch (e) {
		return { ok: false, error: 'Evaluation failed' };
	} finally {
		if (abortControllers.get(messageId) === ctrl) {
			evaluatingTurns.delete(messageId);
			abortControllers.delete(messageId);
		}
	}
}

export function cancelEvaluation(messageId: string): void {
	abortControllers.get(messageId)?.abort();
	evaluatingTurns.delete(messageId);
	abortControllers.delete(messageId);
}
