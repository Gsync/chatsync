import { zodSchema } from 'ai';
import { describe, expect, it } from 'vitest';
import { buildJudgeResultSchema } from './schema';

const rubric = [
	{ name: 'Correctness', description: 'Right.' },
	{ name: 'Clarity', description: 'Clear.' }
];
const schema = buildJudgeResultSchema(['A', 'B'], rubric);

function entry(criterion: string, score = 4) {
	return { criterion, justification: `${criterion} note`, score };
}

function evaluation(responseRef: string, criteria = [entry('Correctness'), entry('Clarity')]) {
	return { responseRef, criteria, summary: `${responseRef} summary` };
}

function result(...evaluations: ReturnType<typeof evaluation>[]) {
	return { evaluations, verdict: 'Close.' };
}

describe('buildJudgeResultSchema', () => {
	it('accepts a complete result unchanged', () => {
		const complete = result(evaluation('A'), evaluation('B'));
		expect(schema.parse(complete)).toEqual(complete);
	});

	it("uses the rubric's spelling and order", () => {
		const parsed = schema.parse(
			result(evaluation('A', [entry('CLARITY', 2), entry(' correctness ', 5)]), evaluation('B'))
		);
		expect(parsed.evaluations[0].criteria).toEqual([
			{ criterion: 'Correctness', justification: ' correctness  note', score: 5 },
			{ criterion: 'Clarity', justification: 'CLARITY note', score: 2 }
		]);
	});

	it('drops criteria and models it was not asked about', () => {
		const parsed = schema.parse(
			result(
				evaluation('A', [entry('Correctness'), entry('Clarity'), entry('Humour')]),
				evaluation('B'),
				evaluation('C')
			)
		);
		expect(parsed).toEqual(result(evaluation('A'), evaluation('B')));
	});

	it.each([
		['a missing criterion', result(evaluation('A', [entry('Correctness')]), evaluation('B'))],
		[
			'a repeated criterion',
			result(
				evaluation('A', [entry('Correctness'), entry('Clarity'), entry('clarity ', 1)]),
				evaluation('B')
			)
		],
		['a missing model', result(evaluation('A'))],
		['a repeated model', result(evaluation('A'), evaluation('B'), evaluation('B'))],
		...[0, 6, 3.5].map((score) => [
			`a score of ${score}`,
			result(evaluation('A', [entry('Correctness', score), entry('Clarity')]), evaluation('B'))
		])
	] as [string, unknown][])('rejects %s', (_, incomplete) => {
		expect(schema.safeParse(incomplete).success).toBe(false);
	});

	it('tells the provider exactly how many models and criteria to score', async () => {
		const longer = [...rubric, { name: 'Tone', description: 'Friendly.' }];
		const json = JSON.stringify(
			await zodSchema(buildJudgeResultSchema(['A', 'B'], longer)).jsonSchema
		);
		const limits = [...json.matchAll(/"(minItems|maxItems)":(\d+)/g)].map((m) => m.slice(1));
		expect(limits.sort()).toEqual([
			['maxItems', '2'],
			['maxItems', '3'],
			['minItems', '2'],
			['minItems', '3']
		]);
	});

	it('asks for each justification before its score, and for no overall or ranking', async () => {
		const json = JSON.stringify(await zodSchema(schema).jsonSchema);
		const keys = [...json.matchAll(/"(criterion|justification|score)":\{/g)].map((m) => m[1]);
		expect(keys).toEqual(['criterion', 'justification', 'score']);
		expect(json).not.toMatch(/overall|ranking/);
	});
});
