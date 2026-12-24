import { z } from 'zod';

export const CriterionScoreSchema = z.object({
	criterion: z.string(),
	score: z.number().int().min(1).max(5),
	justification: z.string()
});

export const PaneEvaluationSchema = z.object({
	responseRef: z.string(),
	criteria: z.array(CriterionScoreSchema),
	overall: z.number().int().min(1).max(5),
	summary: z.string()
});

export const JudgeResultSchema = z.object({
	evaluations: z.array(PaneEvaluationSchema),
	ranking: z.array(
		z.object({
			responseRef: z.string(),
			rank: z.number().int().min(1)
		})
	),
	verdict: z.string()
});

export type JudgeResult = z.infer<typeof JudgeResultSchema>;
