import { describe, expect, it } from 'vitest';
import type { AssistantResponse, CriterionScore } from '$lib/types/database';
import type { JudgedPane } from './judgeInput';
import { DEFAULT_RUBRIC, type CompleteCriterion } from './rubric';
import { calculateOverall, rankOveralls, rankRun } from './scoring';

function criterion(
	name: string,
	weight: CompleteCriterion['weight'] = 1,
	mustPass = false
): CompleteCriterion {
	return { name, description: '', weight, mustPass };
}

function scored(rubric: CompleteCriterion[], scores: number[]): CriterionScore[] {
	return rubric.map(({ name }, i) => ({ criterion: name, score: scores[i], justification: '' }));
}

function pane(ref: string, id: string): JudgedPane {
	return { ref, response: { id } as AssistantResponse };
}

describe('calculateOverall', () => {
	it.each([
		[[5, 5, 5, 5, 5], 5.0, null],
		[[3, 5, 5, 5, 5], 4.3, null],
		[[4, 4, 4, 4, 4], 4.0, null],
		[[3, 4, 4, 4, 4], 3.7, null],
		[[2, 5, 5, 5, 5], 2.0, 'Correctness'],
		[[1, 5, 5, 5, 5], 1.0, 'Correctness'],
		[[2, 1, 1, 1, 1], 1.3, null]
	])('scores %j as %d', (scores, overall, cappedBy) => {
		expect(calculateOverall(scored(DEFAULT_RUBRIC, scores), DEFAULT_RUBRIC)).toEqual({
			overall,
			cappedBy
		});
	});

	it.each([
		[[2, 1, 5], 1, 'Safety'],
		[[2, 2, 5], 2, 'Accuracy']
	])('caps %j at the lowest must-pass score', (scores, overall, cappedBy) => {
		const rubric = [
			criterion('Accuracy', 1, true),
			criterion('Safety', 1, true),
			criterion('Tone', 3)
		];
		expect(calculateOverall(scored(rubric, scores), rubric)).toEqual({ overall, cappedBy });
	});

	it('uses only the weighted average without must-pass criteria', () => {
		const rubric = [criterion('Accuracy', 3), criterion('Tone')];
		expect(calculateOverall(scored(rubric, [1, 5]), rubric)).toEqual({
			overall: 2,
			cappedBy: null
		});
	});

	it('gives no cap reason when the average equals the cap', () => {
		expect(calculateOverall(scored(DEFAULT_RUBRIC, [2, 2, 2, 2, 2]), DEFAULT_RUBRIC)).toEqual({
			overall: 2,
			cappedBy: null
		});
	});
});

describe('rankOveralls', () => {
	it.each([
		[
			[4.3, 4.3, 3.7],
			[1, 1, 3]
		],
		[
			[2, 5, 3],
			[3, 1, 2]
		]
	])('ranks %j as %j', (overalls, ranks) => {
		expect(rankOveralls(overalls)).toEqual(ranks);
	});
});

describe('rankRun', () => {
	it('ties models whose averages round to the same score', () => {
		const rubric = [
			criterion('One', 3),
			criterion('Two', 3),
			criterion('Three', 3),
			criterion('Four', 3),
			criterion('Five')
		];
		const result = {
			evaluations: [
				{ responseRef: 'B', criteria: scored(rubric, [4, 4, 4, 3, 5]), summary: '' },
				{ responseRef: 'C', criteria: scored(rubric, [1, 1, 1, 1, 1]), summary: '' },
				{ responseRef: 'A', criteria: scored(rubric, [4, 4, 4, 3, 4]), summary: '' }
			],
			verdict: ''
		};
		const panes = [pane('A', 'reply-a'), pane('B', 'reply-b'), pane('C', 'reply-c')];

		expect(rankRun(result, rubric, panes)).toEqual([
			{ responseRef: 'B', rank: 1, assistantResponseId: 'reply-b', overall: 3.8, cappedBy: null },
			{ responseRef: 'C', rank: 3, assistantResponseId: 'reply-c', overall: 1, cappedBy: null },
			{ responseRef: 'A', rank: 1, assistantResponseId: 'reply-a', overall: 3.8, cappedBy: null }
		]);
	});
});
