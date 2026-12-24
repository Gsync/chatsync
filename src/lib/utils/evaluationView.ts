import type { CriterionScore, EvaluationWithScores, RankingEntry } from '$lib/types/database';

export interface ScoreColumn {
	id: string;
	name: string;
	rank: number | null;
	rankLabel: string | null;
	overall: number;
	cappedBy: string | null;
	summary: string | null;
	isSelfEvaluated: boolean;
}

export interface CriterionRow {
	criterion: string;
	weight: number | null;
	entries: ((CriterionScore & { behind: number; isBest: boolean }) | null)[];
}

export interface MetricRow {
	label: string;
	cells: ({ text: string; share: number; isBest: boolean } | null)[];
}

export interface EvaluationView {
	columns: ScoreColumn[];
	differences: CriterionRow[];
	ties: CriterionRow[];
	tiesHeading: string;
	metrics: MetricRow[];
	hasSharedLocalTiming: boolean;
	headline: string | null;
	verdict: string | null;
	lastTurn: number | null;
}

type Score = EvaluationWithScores['scores'][number];

function findEntry(score: Score, run: EvaluationWithScores): RankingEntry | undefined {
	return run.ranking.find((e) => e.assistantResponseId === score.assistantResponseId);
}

function findRef(score: Score, run: EvaluationWithScores): string | null {
	const entry = findEntry(score, run);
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
	const winners = columns.filter((c) => c.rank === 1);
	if (winners.length === 0) return null;
	if (winners.length > 1) return `Tie: ${winners.map((c) => c.name).join(' and ')}`;

	const [winner] = winners;
	const bestOther = Math.max(...columns.filter((c) => c !== winner).map((c) => c.overall));
	const marginInTenths = Math.round((winner.overall - bestOther) * 10);
	// In old runs, the judge could rank a response first even though its criteria average lower.
	if (marginInTenths < 0) return `${winner.name} is the judge's pick`;
	return marginInTenths <= 2 ? `${winner.name} wins, but only just` : `${winner.name} wins`;
}

function buildRankLabel(rank: number | null, run: EvaluationWithScores): string | null {
	if (rank === null) return null;
	const ordinal = ['1st', '2nd', '3rd'][rank - 1] ?? `${rank}th`;
	if (run.scores.filter((s) => s.rank === rank).length > 1) return `${ordinal}, tied`;
	return rank === 1 && !isCalculatedRun(run) ? `${ordinal}, judge's pick` : ordinal;
}

function findWeight(criterion: string, run: EvaluationWithScores): number | null {
	if (!isCalculatedRun(run)) return null;
	const weight = run.rubric.find((c) => c.name === criterion)?.weight ?? 1;
	return weight > 1 ? weight : null;
}

function buildCriterionRow({
	criterion,
	weight,
	scores,
	withNames
}: {
	criterion: string;
	weight: number | null;
	scores: Score[];
	withNames: (text: string) => string;
}): CriterionRow {
	const found = scores.map((s) => s.criteria.find((c) => c.criterion === criterion) ?? null);
	const best = Math.max(...found.map((entry) => entry?.score ?? 0));
	const hasLowerScore = found.some((entry) => entry && entry.score < best);
	return {
		criterion,
		weight,
		entries: found.map(
			(entry) =>
				entry && {
					...entry,
					justification: withNames(entry.justification),
					behind: best - entry.score,
					isBest: entry.score === best && hasLowerScore
				}
		)
	};
}

function isTied({ entries }: CriterionRow): boolean {
	return entries.every((entry) => entry?.behind === 0);
}

function buildTiesHeading(ties: CriterionRow[], columnCount: number): string {
	const tiedScores = new Set(ties.map((row) => row.entries[0]?.score));
	if (tiedScores.size !== 1) return 'No difference: same score for every response';
	const everyone = columnCount === 2 ? 'both' : columnCount === 3 ? 'all three' : 'all';
	return `No difference: ${everyone} scored ${[...tiedScores][0]}`;
}

function buildMetricRow(
	label: string,
	values: (number | null | undefined)[],
	format: (value: number) => string
): MetricRow | null {
	const known = values.filter((value) => value != null);
	if (known.length === 0) return null;
	const lowest = Math.min(...known);
	const highest = Math.max(...known);
	return {
		label,
		cells: values.map((value) =>
			value == null
				? null
				: {
						text: format(value),
						share: value / highest,
						isBest: value === lowest && lowest < highest
					}
		)
	};
}

function formatSeconds(ms: number): string {
	return `${(ms / 1000).toFixed(1)} s`;
}

function withoutBest(row: MetricRow | null): MetricRow | null {
	return row && { ...row, cells: row.cells.map((cell) => cell && { ...cell, isBest: false }) };
}

// Panes stream at the same time, so local models slow each other down.
function sharesLocalMachine(scores: Score[]): boolean {
	const local = scores.filter((s) =>
		['ollama', 'lmstudio'].includes(s.assistantResponse?.provider ?? '')
	);
	return local.length > 1;
}

function buildMetrics(scores: Score[], hasSharedLocalTiming: boolean): MetricRow[] {
	const responses = scores.map((s) => s.assistantResponse);
	const timings = [
		buildMetricRow(
			'Total time',
			responses.map((r) => r?.totalLatencyMs),
			formatSeconds
		),
		buildMetricRow(
			'First token',
			responses.map((r) => r?.ttftMs),
			formatSeconds
		)
	];
	return [
		...(hasSharedLocalTiming ? timings.map(withoutBest) : timings),
		withoutBest(
			buildMetricRow(
				'Length',
				responses.map((r) => r?.outputTokens),
				(tokens) => `${tokens.toLocaleString()} tokens`
			)
		)
	].filter((row) => row !== null);
}

function savedAt(score: Score): number {
	return new Date(score.assistantResponse?.createdAt ?? 0).getTime();
}

// Responses are saved in pane order, but the judge returns scores in any order.
export function sortByPane(scores: Score[]): Score[] {
	return [...scores].sort((a, b) => savedAt(a) - savedAt(b));
}

export function isCalculatedRun(run: EvaluationWithScores): boolean {
	return run.ranking.some((entry) => entry.overall !== undefined);
}

// In old runs, the judge's own overall often contradicts its criteria, so average them instead.
export function overallScore(score: Score, run: EvaluationWithScores): number {
	const saved = findEntry(score, run)?.overall;
	if (saved !== undefined) return saved;

	const { criteria, overall } = score;
	if (criteria.length === 0) return overall;
	const total = criteria.reduce((sum, entry) => sum + entry.score, 0);
	return Math.round((total / criteria.length) * 10) / 10;
}

function findLastTurn(run: EvaluationWithScores, turnIds: string[]): number | null {
	const index = turnIds.indexOf(run.messageId);
	return index === -1 ? null : index + 1;
}

export function coverageLabel(run: EvaluationWithScores, turnIds: string[]): string | null {
	const lastTurn = findLastTurn(run, turnIds);
	if (lastTurn === null) return null;
	if (!isCalculatedRun(run)) return `Turn ${lastTurn} only`;
	return lastTurn === 1 ? 'Turn 1' : `Turns 1-${lastTurn}`;
}

export function currentCoverageLabel(run: EvaluationWithScores, turnIds: string[]): string | null {
	const label = coverageLabel(run, turnIds);
	const hasNewerTurns = run.messageId !== turnIds.at(-1);
	return label && isCalculatedRun(run) && hasNewerTurns ? `${label} of ${turnIds.length}` : label;
}

export function buildEvaluationView(run: EvaluationWithScores, turnIds: string[]): EvaluationView {
	const names = buildNames(run);
	const nameByRef = new Map(run.scores.map((s) => [findRef(s, run), names.get(s.id)!]));
	const withNames = (text: string): string =>
		text.replace(/\b[Rr]esponse ([A-E])\b/g, (match, ref: string) => nameByRef.get(ref) ?? match);

	const scores = sortByPane(run.scores);
	const columns = scores.map((score) => ({
		id: score.id,
		name: names.get(score.id)!,
		rank: score.rank,
		rankLabel: buildRankLabel(score.rank, run),
		overall: overallScore(score, run),
		cappedBy: findEntry(score, run)?.cappedBy ?? null,
		summary: score.summary && withNames(score.summary),
		isSelfEvaluated: score.isSelfEvaluated
	}));
	const criteria = new Set(scores.flatMap((s) => s.criteria.map((c) => c.criterion)));
	const rows = [...criteria].map((criterion) =>
		buildCriterionRow({ criterion, weight: findWeight(criterion, run), scores, withNames })
	);
	const ties = rows.filter(isTied);
	const hasSharedLocalTiming = sharesLocalMachine(scores);

	return {
		columns,
		differences: rows.filter((row) => !isTied(row)),
		ties,
		tiesHeading: buildTiesHeading(ties, columns.length),
		metrics: buildMetrics(scores, hasSharedLocalTiming),
		hasSharedLocalTiming,
		headline: buildHeadline(columns),
		verdict: run.verdict && withNames(run.verdict),
		lastTurn: findLastTurn(run, turnIds)
	};
}
