import { describe, expect, it } from 'vitest';
import type { RubricCriterion } from '$lib/types/database';
import {
	DEFAULT_RUBRIC,
	findDuplicateName,
	isDefaultRubric,
	parseRubric,
	resolveRubric
} from './rubric';

const OLD_DEFAULTS: RubricCriterion[] = [
	{ name: 'Correctness', description: 'Factual and logical accuracy.' },
	{ name: 'Relevance', description: 'Addresses what was actually asked.' },
	{ name: 'Completeness', description: 'Covers the necessary scope.' },
	{ name: 'Clarity', description: 'Well-structured and understandable.' },
	{ name: 'Conciseness', description: 'No unnecessary padding.' }
];

const tone = { name: 'Tone', description: 'Friendly.', weight: 2, mustPass: true };

function criteria(count: number) {
	return Array.from({ length: count }, (_, i) => ({ ...tone, name: `Criterion ${i}` }));
}

describe('resolveRubric', () => {
	it.each([
		['nothing saved', null],
		['an untouched copy of the old defaults', OLD_DEFAULTS]
	])('gives the current defaults for %s', (_, saved) => {
		const rubric = resolveRubric(saved);
		expect(rubric.map((c) => [c.name, c.weight, c.mustPass])).toEqual([
			['Correctness', 2, true],
			['Instruction following', 1, false],
			['Completeness', 1, false],
			['Clarity', 1, false],
			['Conciseness', 1, false]
		]);
	});

	it('keeps old defaults with one changed description', () => {
		const saved = OLD_DEFAULTS.with(1, { name: 'Relevance', description: 'Stays on topic.' });
		expect(resolveRubric(saved)).toEqual(
			saved.map((c) => ({ ...c, weight: 1, mustPass: false }))
		);
	});

	it('keeps old defaults that have explicit weights', () => {
		const saved = OLD_DEFAULTS.map((c) => ({ ...c, weight: 1 as const, mustPass: false }));
		expect(resolveRubric(saved)).toEqual(saved);
	});

	it('keeps saved weights and must-pass settings', () => {
		const saved: RubricCriterion[] = [
			{ name: 'Tone', description: '', weight: 3, mustPass: true }
		];
		expect(resolveRubric(saved)).toEqual(saved);
	});
});

describe('findDuplicateName', () => {
	it('ignores case and surrounding spaces', () => {
		const rubric = ['Tone', ' tone '].map((name) => ({ name, description: '' }));
		expect(findDuplicateName(rubric)).toBe('tone');
	});

	it('returns null when every name is different', () => {
		expect(findDuplicateName(OLD_DEFAULTS)).toBeNull();
	});
});

describe('isDefaultRubric', () => {
	it('accepts a copy of the defaults', () => {
		expect(isDefaultRubric(structuredClone(DEFAULT_RUBRIC))).toBe(true);
	});

	it.each([
		['order', DEFAULT_RUBRIC.toReversed()],
		['length', DEFAULT_RUBRIC.slice(1)],
		['a weight', DEFAULT_RUBRIC.with(0, { ...DEFAULT_RUBRIC[0], weight: 3 })],
		['a must-pass setting', DEFAULT_RUBRIC.with(0, { ...DEFAULT_RUBRIC[0], mustPass: false })],
		['a name', DEFAULT_RUBRIC.with(0, { ...DEFAULT_RUBRIC[0], name: 'Accuracy' })],
		['a description', DEFAULT_RUBRIC.with(0, { ...DEFAULT_RUBRIC[0], description: 'Right.' })]
	])('rejects a different %s', (_, rubric) => {
		expect(isDefaultRubric(rubric)).toBe(false);
	});
});

describe('parseRubric', () => {
	it.each([
		['no array', undefined, 'Missing rubric array'],
		['0 criteria', [], 'Rubric must have at least one criterion'],
		['9 criteria', criteria(9), 'Rubric cannot exceed 8 criteria'],
		['a criterion that is not an object', [null], 'Each criterion must be an object'],
		['a blank name', [{ ...tone, name: ' ' }], 'Each criterion must have a non-empty name'],
		['a missing name', [{ description: '' }], 'Each criterion must have a non-empty name'],
		['a non-string description', [{ ...tone, description: 5 }], 'Each description must be text'],
		['duplicate names', [tone, { ...tone, name: ' tone ' }], 'Two criteria are named "tone". Rename one.'],
		['weight 0', [{ ...tone, weight: 0 }], 'Each weight must be 1, 2 or 3'],
		['weight 4', [{ ...tone, weight: 4 }], 'Each weight must be 1, 2 or 3'],
		['weight 1.5', [{ ...tone, weight: 1.5 }], 'Each weight must be 1, 2 or 3'],
		['a text weight', [{ ...tone, weight: '2' }], 'Each weight must be 1, 2 or 3'],
		['a text must-pass', [{ ...tone, mustPass: 'yes' }], 'Must pass must be true or false']
	])('rejects %s', (_, input, message) => {
		expect(parseRubric(input)).toEqual({ ok: false, message });
	});

	it('accepts 8 criteria', () => {
		expect(parseRubric(criteria(8))).toEqual({ ok: true, rubric: criteria(8) });
	});

	it('trims names and drops unknown fields', () => {
		expect(parseRubric([{ ...tone, name: ' Tone ', extra: 1 }])).toEqual({
			ok: true,
			rubric: [tone]
		});
	});

	it('counts a missing weight as 1 and a missing must-pass as false', () => {
		expect(parseRubric([{ name: 'Tone', description: '' }])).toEqual({
			ok: true,
			rubric: [{ name: 'Tone', description: '', weight: 1, mustPass: false }]
		});
	});
});
