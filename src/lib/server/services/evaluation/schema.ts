import { z } from 'zod';
import type { CriterionScore, RubricCriterion } from '$lib/types/database';

type PaneEvaluation = { responseRef: string; criteria: CriterionScore[]; summary: string };

export type JudgeResult = { evaluations: PaneEvaluation[]; verdict: string };

const CriterionScoreSchema = z.object({
	criterion: z.string(),
	// Judges write keys in this order, so the reason comes before the score.
	justification: z.string(),
	score: z.number().int().min(1).max(5)
});

// Without a set length, small local judges skip criteria or repeat models until they run out of
// room. The maximum is only a hint to the provider, because extra items are ignored, not refused.
function listOf<T extends z.ZodType>(item: T, count: number) {
	return z.array(item).min(count).meta({ maxItems: count });
}

function buildRawSchema(modelCount: number, criterionCount: number) {
	const evaluation = z.object({
		responseRef: z.string(),
		criteria: listOf(CriterionScoreSchema, criterionCount),
		summary: z.string()
	});
	return z.object({ evaluations: listOf(evaluation, modelCount), verdict: z.string() });
}

function onlyMatch<T>(items: T[], matches: (item: T) => boolean): T | null {
	const found = items.filter(matches);
	return found.length === 1 ? found[0] : null;
}

function nameKey(name: string): string {
	return name.trim().toLowerCase();
}

function matchCriteria(
	criteria: CriterionScore[],
	rubric: RubricCriterion[]
): CriterionScore[] | null {
	const matched = rubric.map(({ name }) => {
		const scored = onlyMatch(criteria, (c) => nameKey(c.criterion) === nameKey(name));
		return scored && { ...scored, criterion: name };
	});
	return matched.every((c) => c !== null) ? matched : null;
}

function matchEvaluation(
	evaluations: PaneEvaluation[],
	ref: string,
	rubric: RubricCriterion[]
): PaneEvaluation | null {
	const evaluation = onlyMatch(evaluations, (e) => e.responseRef === ref);
	const criteria = evaluation && matchCriteria(evaluation.criteria, rubric);
	return criteria && { ...evaluation, criteria };
}

export function buildJudgeResultSchema(
	refs: string[],
	rubric: RubricCriterion[]
): z.ZodType<JudgeResult> {
	const raw = buildRawSchema(refs.length, rubric.length);
	return raw.transform(({ evaluations, verdict }, ctx) => {
		const matched = refs.map((ref) => matchEvaluation(evaluations, ref, rubric));
		if (matched.every((e) => e !== null)) return { evaluations: matched, verdict };

		ctx.addIssue('Every model needs exactly one score for every criterion');
		return z.NEVER;
	});
}
