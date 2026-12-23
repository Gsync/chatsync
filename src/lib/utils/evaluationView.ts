import type { CriterionScore, EvaluationWithScores } from '$lib/types/database';

export interface ScoreColumn {
	id: string;
	name: string;
	rank: number | null;
	overall: number;
	summary: string | null;
	isSelfEvaluated: boolean;
	criteria: CriterionScore[];
}

export interface EvaluationView {
	columns: ScoreColumn[];
	criteria: string[];
	headline: string | null;
	verdict: string | null;
}

type Score = EvaluationWithScores['scores'][number];

function findRef(score: Score, run: EvaluationWithScores): string | null {
	const entry = run.ranking.find((e) => e.assistantResponseId === score.assistantResponseId);
	if (entry) return entry.responseRef;
	// Older runs don't store the response id, so recover the ref through an unambiguous rank.
	const sameRank = run.ranking.filter((entry) => entry.rank === score.rank);
	return sameRank.length === 1 ? sameRank[0].responseRef : null;
}

function buildNames(run: EvaluationWithScores): Map<string, string> {
	const modelNames = run.scores.map((s) => s.assistantResponse?.modelName ?? 'Unknown model');
	return new Map(
		run.scores.map((score, i) => {
			const name = modelNames[i];
			const isDuplicate = modelNames.filter((other) => other === name).length > 1;
			return [score.id, isDuplicate ? `${name} (${findRef(score, run) ?? i + 1})` : name];
		})
	);
}

function buildHeadline(columns: ScoreColumn[]): string | null {
	const winners = columns.filter((c) => c.rank === 1).map((c) => c.name);
	if (winners.length === 0) return null;
	return winners.length === 1 ? `${winners[0]} wins` : `Tie: ${winners.join(' and ')}`;
}

function savedAt(score: Score): number {
	return new Date(score.assistantResponse?.createdAt ?? 0).getTime();
}

// Responses are saved in pane order, but the judge returns scores in any order.
export function sortByPane(scores: Score[]): Score[] {
	return [...scores].sort((a, b) => savedAt(a) - savedAt(b));
}

// The judge's own overall often contradicts its criteria, so average them instead.
export function overallScore({ criteria, overall }: Score): number {
	if (criteria.length === 0) return overall;
	const total = criteria.reduce((sum, entry) => sum + entry.score, 0);
	return Math.round((total / criteria.length) * 10) / 10;
}

export function buildEvaluationView(run: EvaluationWithScores): EvaluationView {
	const names = buildNames(run);
	const nameByRef = new Map(run.scores.map((s) => [findRef(s, run), names.get(s.id)!]));
	const withNames = (text: string): string =>
		text.replace(/\b[Rr]esponse ([A-E])\b/g, (match, ref: string) => nameByRef.get(ref) ?? match);

	const columns = sortByPane(run.scores).map((score) => ({
		id: score.id,
		name: names.get(score.id)!,
		rank: score.rank,
		overall: overallScore(score),
		summary: score.summary && withNames(score.summary),
		isSelfEvaluated: score.isSelfEvaluated,
		criteria: score.criteria.map((c) => ({ ...c, justification: withNames(c.justification) }))
	}));

	return {
		columns,
		criteria: [...new Set(columns.flatMap((c) => c.criteria.map((entry) => entry.criterion)))],
		headline: buildHeadline(columns),
		verdict: run.verdict && withNames(run.verdict)
	};
}
