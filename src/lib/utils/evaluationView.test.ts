import { expect, test } from 'vitest';
import type { EvaluationWithScores } from '$lib/types/database';
import { overallScore } from './evaluationView';

type Score = EvaluationWithScores['scores'][number];

function makeScore(overall: number, criterionScores: number[]): Score {
	return {
		id: 'score',
		evaluationId: 'evaluation',
		assistantResponseId: 'response',
		criteria: criterionScores.map((score, i) => ({
			criterion: `Criterion ${i}`,
			score,
			justification: ''
		})),
		overall,
		rank: 1,
		isSelfEvaluated: false,
		summary: null
	};
}

test('overall score is the criteria average, not the number the judge returned', () => {
	expect(overallScore(makeScore(5, [5, 5, 5, 5, 4]))).toBe(4.8);
	expect(overallScore(makeScore(4, [5, 5, 5, 5, 4]))).toBe(4.8);
});

test('overall score is rounded to one decimal', () => {
	expect(overallScore(makeScore(4, [5, 4, 4]))).toBe(4.3);
});

test('overall score falls back to the judge when it scored no criteria', () => {
	expect(overallScore(makeScore(3, []))).toBe(3);
});
