import { expect, test } from 'vitest';
import type { EvaluationWithScores } from '$lib/types/database';
import {
	buildEvaluationView,
	coverageLabel,
	currentCoverageLabel,
	isCalculatedRun,
	overallScore
} from './evaluationView';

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

function makeRun(overrides: Partial<EvaluationWithScores> = {}): EvaluationWithScores {
	return {
		id: 'evaluation',
		messageId: 'message',
		conversationId: 'conversation',
		judgeModelId: 'ollama:judge',
		judgeProvider: 'ollama',
		judgeModelName: 'judge',
		rubric: [],
		ranking: [],
		verdict: null,
		createdAt: new Date(0),
		scores: [],
		...overrides
	};
}

function makePane(modelName: string, rank: number, criteria: Record<string, number>): Score {
	return {
		...makeScore(3, []),
		id: modelName,
		assistantResponseId: modelName,
		rank,
		criteria: Object.entries(criteria).map(([criterion, score]) => ({
			criterion,
			score,
			justification: ''
		})),
		assistantResponse: { modelName, createdAt: new Date(0) }
	};
}

function makeOldRun(panes: Score[]): EvaluationWithScores {
	return makeRun({
		ranking: panes.map((pane, i) => ({
			responseRef: 'ABC'[i],
			rank: pane.rank!,
			assistantResponseId: pane.assistantResponseId
		})),
		scores: panes
	});
}

function makeNewRun(
	panes: { score: Score; overall: number; cappedBy?: string }[],
	overrides: Partial<EvaluationWithScores> = {}
): EvaluationWithScores {
	return makeRun({
		rubric: [
			{ name: 'Correctness', description: '', weight: 2, mustPass: true },
			{ name: 'Clarity', description: '', weight: 1, mustPass: false }
		],
		ranking: panes.map(({ score, overall, cappedBy }, i) => ({
			responseRef: 'ABC'[i],
			rank: score.rank!,
			assistantResponseId: score.assistantResponseId,
			overall,
			cappedBy: cappedBy ?? null
		})),
		scores: panes.map(({ score }) => score),
		...overrides
	});
}

test('overall score is the criteria average, not the number the judge returned', () => {
	expect(overallScore(makeScore(5, [5, 5, 5, 5, 4]), makeRun())).toBe(4.8);
	expect(overallScore(makeScore(4, [5, 5, 5, 5, 4]), makeRun())).toBe(4.8);
});

test('overall score is rounded to one decimal', () => {
	expect(overallScore(makeScore(4, [5, 4, 4]), makeRun())).toBe(4.3);
});

test('overall score falls back to the judge when it scored no criteria', () => {
	expect(overallScore(makeScore(3, []), makeRun())).toBe(3);
});

test('names tied responses in the judge text', () => {
	const tied = ['First', 'Second'].map((modelName, i) => ({
		...makeScore(5, [5]),
		id: modelName,
		assistantResponseId: modelName,
		assistantResponse: { modelName, createdAt: new Date(i) }
	}));
	const run = makeRun({
		ranking: [
			{ responseRef: 'A', rank: 1, assistantResponseId: 'Second' },
			{ responseRef: 'B', rank: 1, assistantResponseId: 'First' }
		],
		verdict: 'Response A matches Response B.',
		scores: tied
	});
	expect(buildEvaluationView(run, []).verdict).toBe('Second matches First.');
});

test('an old run keeps its average, saved ranks and wording', () => {
	const run = makeOldRun([
		makePane('First', 1, { Correctness: 5, Clarity: 5, Depth: 5, Tone: 5, Format: 4 }),
		makePane('Second', 2, { Correctness: 4, Clarity: 4, Depth: 4, Tone: 4, Format: 4 })
	]);
	const view = buildEvaluationView(run, ['message']);

	expect(isCalculatedRun(run)).toBe(false);
	expect(view.columns.map((c) => c.overall)).toEqual([4.8, 4]);
	expect(view.columns.map((c) => c.rankLabel)).toEqual(["1st, judge's pick", '2nd']);
	expect(view.columns.map((c) => c.cappedBy)).toEqual([null, null]);
	expect(view.headline).toBe('First wins');
});

test("an old run's winner with a lower average is the judge's pick", () => {
	const run = makeOldRun([
		makePane('First', 1, { Correctness: 3, Clarity: 3 }),
		makePane('Second', 2, { Correctness: 5, Clarity: 5 })
	]);
	expect(buildEvaluationView(run, []).headline).toBe("First is the judge's pick");
});

test('a new run shows its saved overall and cap reason', () => {
	const run = makeNewRun([
		{
			score: makePane('First', 1, { Correctness: 2, Clarity: 5, Depth: 5 }),
			overall: 2,
			cappedBy: 'Correctness'
		},
		{ score: makePane('Second', 2, { Correctness: 1, Clarity: 1, Depth: 1 }), overall: 1 }
	]);
	const [winner, other] = buildEvaluationView(run, []).columns;

	expect(isCalculatedRun(run)).toBe(true);
	expect(overallScore(run.scores[0], run)).toBe(2);
	expect(winner).toMatchObject({ overall: 2, cappedBy: 'Correctness', rankLabel: '1st' });
	expect(other).toMatchObject({ overall: 1, cappedBy: null, rankLabel: '2nd' });
});

test('a new run with two winners is a tie', () => {
	const run = makeNewRun([
		{ score: makePane('First', 1, { Correctness: 4, Clarity: 4 }), overall: 4 },
		{ score: makePane('Second', 1, { Correctness: 4, Clarity: 4 }), overall: 4 }
	]);
	const view = buildEvaluationView(run, []);

	expect(view.columns.map((c) => c.rankLabel)).toEqual(['1st, tied', '1st, tied']);
	expect(view.headline).toBe('Tie: First and Second');
});

test('only criteria above 1x in a new run show a weight', () => {
	const panes = [
		makePane('First', 1, { Correctness: 5, Clarity: 4 }),
		makePane('Second', 2, { Correctness: 4, Clarity: 4 })
	];
	const newRun = makeNewRun([
		{ score: panes[0], overall: 4.7 },
		{ score: panes[1], overall: 4 }
	]);
	const weights = (run: EvaluationWithScores): Record<string, number | null> => {
		const { differences, ties } = buildEvaluationView(run, []);
		return Object.fromEntries([...differences, ...ties].map((r) => [r.criterion, r.weight]));
	};

	expect(weights(newRun)).toEqual({ Correctness: 2, Clarity: null });
	expect(weights({ ...makeOldRun(panes), rubric: newRun.rubric })).toEqual({
		Correctness: null,
		Clarity: null
	});
});

const TURN_IDS = ['turn-1', 'turn-2', 'turn-3'];
const calculated = [{ score: makePane('First', 1, { Correctness: 4 }), overall: 4 }];

test.each([
	['turn-1', 'Turn 1', 'Turn 1 of 3', 1],
	['turn-2', 'Turns 1-2', 'Turns 1-2 of 3', 2],
	['turn-3', 'Turns 1-3', 'Turns 1-3', 3],
	['unknown', null, null, null]
])('a new run ending at %s covers %s', (messageId, label, currentLabel, lastTurn) => {
	const run = makeNewRun(calculated, { messageId });
	expect(coverageLabel(run, TURN_IDS)).toBe(label);
	expect(currentCoverageLabel(run, TURN_IDS)).toBe(currentLabel);
	expect(buildEvaluationView(run, TURN_IDS).lastTurn).toBe(lastTurn);
});

test('an old run covers only its own turn', () => {
	const run = makeRun({ messageId: 'turn-2' });
	expect(coverageLabel(run, TURN_IDS)).toBe('Turn 2 only');
	expect(currentCoverageLabel(run, TURN_IDS)).toBe('Turn 2 only');
	expect(buildEvaluationView(run, TURN_IDS).lastTurn).toBe(2);
});
