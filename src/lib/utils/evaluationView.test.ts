import { expect, test } from 'vitest';
import type { EvaluationWithScores } from '$lib/types/database';
import { buildEvaluationView, overallScore } from './evaluationView';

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

test('names tied responses in the judge text', () => {
	const tied = ['First', 'Second'].map((modelName, i) => ({
		...makeScore(5, [5]),
		id: modelName,
		assistantResponseId: modelName,
		assistantResponse: { modelName, createdAt: new Date(i) }
	}));
	const run: EvaluationWithScores = {
		id: 'evaluation',
		messageId: 'message',
		conversationId: 'conversation',
		judgeModelId: 'ollama:judge',
		judgeProvider: 'ollama',
		judgeModelName: 'judge',
		rubric: [],
		ranking: [
			{ responseRef: 'A', rank: 1, assistantResponseId: 'Second' },
			{ responseRef: 'B', rank: 1, assistantResponseId: 'First' }
		],
		verdict: 'Response A matches Response B.',
		createdAt: new Date(0),
		scores: tied
	};
	expect(buildEvaluationView(run).verdict).toBe('Second matches First.');
});
