import { db } from '$lib/server/db';
import { evaluations, evaluationScores, userPreferences } from '$lib/server/db/schema';
import { eq, and, desc } from 'drizzle-orm';
import { isInProjectOf } from '$lib/server/services/project';
import type { EvaluationWithScores, RankingEntry } from '$lib/types/database';
import {
	resolveEvalLimits,
	type EvalLimits,
	type SavedEvalLimits
} from '$lib/utils/evaluationLimit';
import type { JudgedPane } from './judgeInput';
import { resolveRubric, type CompleteCriterion } from './rubric';
import type { JudgeResult } from './schema';

const WITH_SCORED_RESPONSES = {
	scores: {
		with: {
			assistantResponse: {
				columns: {
					modelId: true,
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

export async function getEvalLimits(userId: string): Promise<EvalLimits> {
	const prefs = await db.query.userPreferences.findFirst({
		where: eq(userPreferences.userId, userId)
	});
	return resolveEvalLimits(
		prefs ? { local: prefs.evalLimitLocal, cloud: prefs.evalLimitCloud } : null
	);
}

export async function saveEvalLimits(userId: string, limits: SavedEvalLimits): Promise<void> {
	const set = { evalLimitLocal: limits.local, evalLimitCloud: limits.cloud };
	await db
		.insert(userPreferences)
		.values({ userId, ...set })
		.onConflictDoUpdate({ target: userPreferences.userId, set });
}

export async function addEvaluation(input: {
	messageId: string;
	conversationId: string;
	judge: { modelId: string; provider: string; name: string };
	rubric: CompleteCriterion[];
	result: JudgeResult;
	ranking: RankingEntry[];
	panes: JudgedPane[];
}): Promise<EvaluationWithScores> {
	const { messageId, conversationId, judge, rubric, result, ranking, panes } = input;
	return await db.transaction(async (tx) => {
		const [evaluation] = await tx
			.insert(evaluations)
			.values({
				messageId,
				conversationId,
				judgeModelId: judge.modelId,
				judgeProvider: judge.provider,
				judgeModelName: judge.name,
				rubric,
				ranking,
				verdict: result.verdict
			})
			.returning();

		const scoreRows = result.evaluations.map(({ responseRef, criteria, summary }) => {
			const { response } = panes.find((p) => p.ref === responseRef)!;
			const { overall, rank } = ranking.find((r) => r.responseRef === responseRef)!;
			return {
				evaluationId: evaluation.id,
				assistantResponseId: response.id,
				criteria,
				// This column is an integer. The exact score is in `ranking`.
				overall: Math.round(overall!),
				rank,
				isSelfEvaluated: response.modelId === judge.modelId,
				summary
			};
		});

		const scores = await tx.insert(evaluationScores).values(scoreRows).returning();

		return { ...evaluation, scores };
	});
}

export async function getLatestEvaluation(
	conversationId: string
): Promise<EvaluationWithScores | null> {
	const result = await db.query.evaluations.findFirst({
		where: eq(evaluations.conversationId, conversationId),
		orderBy: [desc(evaluations.createdAt)],
		with: WITH_SCORED_RESPONSES
	});
	return result ?? null;
}

export async function getEvaluations(conversationId: string): Promise<EvaluationWithScores[]> {
	const results = await db.query.evaluations.findMany({
		where: eq(evaluations.conversationId, conversationId),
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
		.where(and(eq(conversations.id, conversationId), isInProjectOf(userId)));
}
