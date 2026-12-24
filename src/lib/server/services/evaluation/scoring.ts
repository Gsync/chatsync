import type { CriterionScore, RankingEntry } from '$lib/types/database';
import type { JudgedPane } from './judgeInput';
import type { CompleteCriterion } from './rubric';
import type { JudgeResult } from './schema';

const HIGHEST_FAILING_SCORE = 2;

function weightedAverage(scored: { weight: number; score: number }[]): number {
	const totalWeight = scored.reduce((total, { weight }) => total + weight, 0);
	const sum = scored.reduce((total, { weight, score }) => total + weight * score, 0);
	// Multiplying first avoids floating-point errors at .05.
	return Math.round((sum * 10) / totalWeight) / 10;
}

export function calculateOverall(
	criteria: CriterionScore[],
	rubric: CompleteCriterion[]
): { overall: number; cappedBy: string | null } {
	const scoreByName = new Map(criteria.map((c) => [c.criterion, c.score]));
	const scored = rubric.map((c) => ({ ...c, score: scoreByName.get(c.name)! }));
	const average = weightedAverage(scored);

	const failing = scored.filter((c) => c.mustPass && c.score <= HIGHEST_FAILING_SCORE);
	const cap = failing.find((c) => failing.every((other) => c.score <= other.score));
	if (!cap || average <= cap.score) return { overall: average, cappedBy: null };
	return { overall: cap.score, cappedBy: cap.name };
}

export function rankOveralls(overalls: number[]): number[] {
	return overalls.map((overall) => 1 + overalls.filter((other) => other > overall).length);
}

export function rankRun(
	result: JudgeResult,
	rubric: CompleteCriterion[],
	panes: JudgedPane[]
): RankingEntry[] {
	const responseIds = new Map(panes.map(({ ref, response }) => [ref, response.id]));
	const scores = result.evaluations.map(({ criteria }) => calculateOverall(criteria, rubric));
	const ranks = rankOveralls(scores.map(({ overall }) => overall));
	return result.evaluations.map(({ responseRef }, i) => ({
		responseRef,
		rank: ranks[i],
		assistantResponseId: responseIds.get(responseRef),
		...scores[i]
	}));
}
