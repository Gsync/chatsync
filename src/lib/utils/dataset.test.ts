import { describe, expect, it } from 'vitest';
import type { DatasetSummary, TestCaseSummary } from '$lib/types/database';
import { TEXT_TOO_LONG } from './chatSettings';
import { getDatasetDeleteMessage, getVariablesHint, parseTestCaseRequest } from './dataset';

function testCases(...sets: string[][]): TestCaseSummary[] {
	return sets.map((variableNames) => ({ variableNames }) as TestCaseSummary);
}

describe('variables hint', () => {
	it.each([
		['the dataset is empty', [], ['resume'], null],
		['one test case uses the same names', [['b', 'a']], ['a', 'b'], null],
		[
			'all use one other set',
			[['resumeText'], ['resumeText']],
			['resume'],
			'Other test cases in this dataset use resumeText.'
		],
		['the others are plain text', [[], []], ['resume'], null],
		[
			'there are several sets',
			[['cv'], ['resumeText'], ['resumeText']],
			['resume'],
			'Some test cases in this dataset use resumeText.'
		],
		[
			'two sets tie',
			[['cv'], ['resumeText']],
			['resume'],
			'Some test cases in this dataset use cv.'
		]
	])('is right when %s', (_, sets, names, expected) => {
		expect(getVariablesHint(testCases(...sets), names)).toBe(expected);
	});
});

describe('save request', () => {
	it('trims the names and drops a blank note', () => {
		const input = { name: ' Career gap ', note: ' \n', dataset: { name: ' Resumes ' } };

		expect(parseTestCaseRequest(input)).toMatchObject({
			ok: true,
			request: { name: 'Career gap', note: '', dataset: { name: 'Resumes' } }
		});
	});

	it('keeps a note exactly', () => {
		const note = ' \n  Mention the gap.\n ';
		const input = { name: 'Career gap', note, dataset: { id: 'd1' } };

		expect(parseTestCaseRequest(input)).toMatchObject({ ok: true, request: { note } });
	});

	it('reports every error at its own field', () => {
		const input = { name: ' ', note: 'a'.repeat(20_001) };

		expect(parseTestCaseRequest(input)).toEqual({
			ok: false,
			errors: {
				name: 'Enter a test case name.',
				note: TEXT_TOO_LONG,
				dataset: 'Choose a dataset.'
			}
		});
	});

	it('accepts a name of 60 characters, but not 61', () => {
		const parse = (length: number) =>
			parseTestCaseRequest({ name: 'a'.repeat(length), dataset: { id: 'd1' } });

		expect(parse(60).ok).toBe(true);
		expect(parse(61)).toEqual({ ok: false, errors: { name: 'Use 60 characters or fewer.' } });
	});
});

it('says that past runs survive the dataset', () => {
	const dataset = { name: 'Resumes', testCaseCount: 2 } as DatasetSummary;

	expect(getDatasetDeleteMessage(dataset)).toBe(
		'"Resumes" and its 2 test cases will be permanently deleted. Past runs keep their own copies.'
	);
});
