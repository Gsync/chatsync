import { db } from '$lib/server/db';
import { evaluations, evaluationScores, userPreferences } from '$lib/server/db/schema';
import { eq, and, desc } from 'drizzle-orm';
import type { RubricCriterion, EvaluationWithScores } from '$lib/types/database';
import { resolveRubric, type CompleteCriterion } from './rubric';
import type { JudgeResult } from './schema';

export const WITH_SCORED_RESPONSES = {
	scores: {
		with: {
			assistantResponse: {
				columns: {
					modelName: true,
					provider: true,
					createdAt: true,
					ttftMs: true,
					totalLatencyMs: true,
					outputTokens: true
				}
			}
		}
	}
} as const;

export async function getUserRubric(userId: string): Promise<CompleteCriterion[]> {
	const prefs = await db.query.userPreferences.findFirst({
		where: eq(userPreferences.userId, userId)
	});
	return resolveRubric(prefs?.evalRubric ?? null);
}

export async function saveUserRubric(
	userId: string,
	rubric: CompleteCriterion[] | null
): Promise<void> {
	await db
		.insert(userPreferences)
		.values({ userId, evalRubric: rubric })
		.onConflictDoUpdate({ target: userPreferences.userId, set: { evalRubric: rubric } });
}

export async function addEvaluation(
	messageId: string,
	conversationId: string,
	judgeModelId: string,
	judgeProvider: string,
	judgeModelName: string,
	rubric: RubricCriterion[],
	judgeResult: JudgeResult,
	refToResponseId: Map<string, string>,
	paneModelIds: Map<string, string>
): Promise<EvaluationWithScores> {
	return await db.transaction(async (tx) => {
		const [evaluation] = await tx
			.insert(evaluations)
			.values({
				messageId,
				conversationId,
				judgeModelId,
				judgeProvider,
				judgeModelName,
				rubric,
				ranking: judgeResult.ranking.map((entry) => ({
					...entry,
					assistantResponseId: refToResponseId.get(entry.responseRef)
				})),
				verdict: judgeResult.verdict
			})
			.returning();

		const rankMap = new Map(judgeResult.ranking.map((r) => [r.responseRef, r.rank]));

		const scoreRows = judgeResult.evaluations.map((paneEval) => {
			const assistantResponseId = refToResponseId.get(paneEval.responseRef)!;
			const paneModelId = paneModelIds.get(paneEval.responseRef) ?? '';
			return {
				evaluationId: evaluation.id,
				assistantResponseId,
				criteria: paneEval.criteria,
				overall: paneEval.overall,
				rank: rankMap.get(paneEval.responseRef) ?? null,
				isSelfEvaluated: paneModelId === judgeModelId,
				summary: paneEval.summary
			};
		});

		const scores = await tx.insert(evaluationScores).values(scoreRows).returning();

		return { ...evaluation, scores };
	});
}

export async function getLatestEvaluationForMessage(
	messageId: string
): Promise<EvaluationWithScores | null> {
	const result = await db.query.evaluations.findFirst({
		where: eq(evaluations.messageId, messageId),
		orderBy: [desc(evaluations.createdAt)],
		with: WITH_SCORED_RESPONSES
	});
	return result ?? null;
}

export async function getEvaluationsForMessage(
	messageId: string
): Promise<EvaluationWithScores[]> {
	const results = await db.query.evaluations.findMany({
		where: eq(evaluations.messageId, messageId),
		orderBy: [desc(evaluations.createdAt)],
		with: WITH_SCORED_RESPONSES
	});
	return results;
}

export async function updateConversationJudge(
	conversationId: string,
	userId: string,
	judgeModelId: string | null
): Promise<void> {
	const { conversations } = await import('$lib/server/db/schema');
	await db
		.update(conversations)
		.set({ judgeModelId })
		.where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)));
}
