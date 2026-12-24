import { z } from 'zod';
import type { RubricCriterion } from '$lib/types/database';

export type CompleteCriterion = Required<RubricCriterion>;

export const DEFAULT_RUBRIC: CompleteCriterion[] = [
	{
		name: 'Correctness',
		description:
			'Facts, calculations, code and conclusions are accurate, logically supported and free of fabrication. Uncertainty is acknowledged where appropriate. Score 2 or lower if a major error in any turn is never corrected; 3 if the main answers hold but supporting details are wrong. An error the model later corrects counts for less.',
		weight: 2,
		mustPass: true
	},
	{
		name: 'Instruction following',
		description:
			'Directly addresses each request and respects explicit constraints, format and intent, including those from earlier turns.',
		weight: 1,
		mustPass: false
	},
	{
		name: 'Completeness',
		description: 'Covers all necessary aspects of each request without significant omissions.',
		weight: 1,
		mustPass: false
	},
	{
		name: 'Clarity',
		description: 'Communicates clearly and precisely, with appropriate structure.',
		weight: 1,
		mustPass: false
	},
	{
		name: 'Conciseness',
		description:
			'Avoids repetition, padding and irrelevant detail without losing necessary information.',
		weight: 1,
		mustPass: false
	}
];

// Reset used to save a copy of these, so an exact match means "not customised".
const LEGACY_DEFAULT_RUBRIC: RubricCriterion[] = [
	{ name: 'Correctness', description: 'Factual and logical accuracy.' },
	{ name: 'Relevance', description: 'Addresses what was actually asked.' },
	{ name: 'Completeness', description: 'Covers the necessary scope.' },
	{ name: 'Clarity', description: 'Well-structured and understandable.' },
	{ name: 'Conciseness', description: 'No unnecessary padding.' }
];

const NAME_MESSAGE = 'Each criterion must have a non-empty name';

const RubricSchema = z
	.array(
		z.object(
			{
				name: z.string(NAME_MESSAGE).trim().min(1, NAME_MESSAGE),
				description: z.string('Each description must be text'),
				weight: z.literal([1, 2, 3], 'Each weight must be 1, 2 or 3').default(1),
				mustPass: z.boolean('Must pass must be true or false').default(false)
			},
			'Each criterion must be an object'
		),
		'Missing rubric array'
	)
	.min(1, 'Rubric must have at least one criterion')
	.max(8, 'Rubric cannot exceed 8 criteria');

function sameRubric(a: RubricCriterion[], b: RubricCriterion[]): boolean {
	return (
		a.length === b.length &&
		a.every(
			(c, i) =>
				c.name === b[i].name &&
				c.description === b[i].description &&
				c.weight === b[i].weight &&
				c.mustPass === b[i].mustPass
		)
	);
}

export function resolveRubric(saved: RubricCriterion[] | null): CompleteCriterion[] {
	if (!saved || sameRubric(saved, LEGACY_DEFAULT_RUBRIC)) return DEFAULT_RUBRIC;
	return saved.map((c) => ({ ...c, weight: c.weight ?? 1, mustPass: c.mustPass ?? false }));
}

export function isDefaultRubric(rubric: CompleteCriterion[]): boolean {
	return sameRubric(rubric, DEFAULT_RUBRIC);
}

export function findDuplicateName(rubric: RubricCriterion[]): string | null {
	const names = rubric.map((c) => c.name.trim());
	const keys = names.map((name) => name.toLowerCase());
	return names.find((_, i) => keys.indexOf(keys[i]) < i) ?? null;
}

export function parseRubric(
	input: unknown
): { ok: true; rubric: CompleteCriterion[] } | { ok: false; message: string } {
	const parsed = RubricSchema.safeParse(input);
	if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

	const duplicate = findDuplicateName(parsed.data);
	if (duplicate) {
		return { ok: false, message: `Two criteria are named "${duplicate}". Rename one.` };
	}
	return { ok: true, rubric: parsed.data };
}
