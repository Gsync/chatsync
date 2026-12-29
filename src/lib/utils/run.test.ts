import { describe, expect, it } from 'vitest';
import {
	ADDED_TEXT_TOO_LONG,
	buildRequest,
	describeProblems,
	describeRunEnd,
	findChanges,
	findMissingNames,
	fitsPrompt,
	formatStart,
	getReplyMark,
	MESSAGE_NEEDED,
	parseRunRequest,
	resolveAdditions,
	usesTestCase
} from './run';

const BOTH = { systemPrompt: 'Review', userMessage: 'Check {{cv}} for {{job}}' };
const SYSTEM_ONLY = { systemPrompt: 'Review', userMessage: '' };
const FIXED = { systemPrompt: 'For {{team}}', userMessage: 'Summarize our conversation.' };
const TEST_CASE = {
	plainText: null,
	template: 'Look at {{cv}}',
	variableValues: { cv: 'Priya {{job}}', extra: 'x' }
};

const details = (variableNames: string[], template: string[] | null = ['cv']) => ({
	variableNames,
	templateNames: template ?? [],
	messageKind: template ? ('template' as const) : ('none' as const)
});

describe('fit', () => {
	it.each([
		['has every value', BOTH, details(['cv', 'job', 'extra']), [], true],
		['lacks one', BOTH, details(['cv']), ['job'], false],
		['gives its own message', SYSTEM_ONLY, details(['cv']), [], true],
		['has an incomplete message of its own', SYSTEM_ONLY, details([]), ['cv'], false],
		[
			'has an incomplete message that the prompt replaces',
			BOTH,
			details(['cv', 'job'], ['old']),
			[],
			true
		],
		['has no message, and the prompt has none', SYSTEM_ONLY, details(['cv'], null), [], false],
		['is not used by the prompt', FIXED, details(['cv', 'team']), [], false]
	])('when the test case %s', (_, prompt, testCase, missing, fits) => {
		expect(findMissingNames(prompt, testCase)).toEqual(missing);
		expect(fitsPrompt(prompt, testCase)).toBe(fits);
	});

	it('ignores variables in the system prompt', () => {
		expect(usesTestCase(FIXED)).toBe(false);
	});
});

describe('building a request', () => {
	it("fills in the prompt's message once, so a value can contain a variable's text", () => {
		const testCase = { ...TEST_CASE, variableValues: { cv: 'Priya {{job}}', job: 'PM' } };
		expect(buildRequest(BOTH, testCase)).toEqual({
			ok: true,
			systemPrompt: 'Review',
			template: BOTH.userMessage,
			userMessage: 'Check Priya {{job}} for PM'
		});
	});

	it("uses the test case's own message when the prompt has none", () => {
		expect(buildRequest(SYSTEM_ONLY, TEST_CASE)).toMatchObject({
			template: 'Look at {{cv}}',
			userMessage: 'Look at Priya {{job}}'
		});
	});

	it('refuses a missing value', () => {
		expect(buildRequest(BOTH, TEST_CASE)).toEqual({ ok: false, message: 'Missing value for job' });
	});

	const LITERAL = { plainText: 'Explain {{cv}}', template: null, variableValues: { cv: 'Priya' } };

	it('sends plain text as typed, even if a value has the name in its braces', () => {
		expect(buildRequest(SYSTEM_ONLY, LITERAL)).toEqual({
			ok: true,
			systemPrompt: 'Review',
			template: null,
			userMessage: 'Explain {{cv}}'
		});
	});

	it("lets the prompt's message replace plain text", () => {
		expect(buildRequest({ ...BOTH, userMessage: 'Check {{cv}}' }, LITERAL)).toMatchObject({
			template: 'Check {{cv}}',
			userMessage: 'Check Priya'
		});
	});

	it('asks for a message when neither has one', () => {
		const valuesOnly = { ...LITERAL, plainText: null };
		expect(buildRequest(SYSTEM_ONLY, valuesOnly)).toEqual({ ok: false, message: MESSAGE_NEEDED });
	});

	it('fills in every use once and keeps the spaces of a value', () => {
		const testCase = { plainText: null, template: null, variableValues: { cv: ' {{job}} ' } };
		const prompt = { systemPrompt: '', userMessage: '{{cv}}|{{ cv }}' };
		expect(buildRequest(prompt, testCase)).toMatchObject({ userMessage: ' {{job}} | {{job}} ' });
	});
});

describe('values added for one run', () => {
	const testCase = { plainText: null, template: 'Look at {{cv}}', variableValues: { cv: 'Priya' } };
	const prompt = { systemPrompt: '', userMessage: '{{resume}} for {{job}}' };

	it('fills in a match and a typed value, and keeps the others', () => {
		const additions = { resume: { source: 'cv' }, job: { text: 'PM' } };
		expect(resolveAdditions(prompt, testCase, additions)).toEqual({
			ok: true,
			values: { cv: 'Priya', resume: 'Priya', job: 'PM' }
		});
	});

	it.each([
		['a value that is not missing', { cv: { text: 'Other' } }],
		['a name that nothing uses', { other: { text: 'x' } }],
		['a source that is gone', { resume: { source: 'old' } }]
	])('refuses %s', (_, additions) => {
		expect(resolveAdditions(prompt, testCase, additions).ok).toBe(false);
	});
});

it.each([
	['stop', false, null],
	['length', false, 'cut'],
	['content-filter', false, 'blocked'],
	['content-filter', true, 'blocked'],
	['stop', true, 'empty'],
	['length', true, 'cut']
])('marks a reply that ended with %s (empty: %s) as %s', (finishReason, isEmpty, mark) => {
	expect(getReplyMark({ finishReason, isEmpty })).toBe(mark);
});

describe('a run request', () => {
	const DATE = '2026-12-28T10:00:00.123Z';
	const body = {
		datasetId: 'd1',
		prompt: { id: 'p1', updatedAt: DATE },
		modelId: 'ollama:llama3.2:3b',
		modelName: 'llama3.2:3b',
		temperature: null,
		testCases: [
			{ id: 't1', updatedAt: DATE },
			{ id: 't2', updatedAt: DATE }
		]
	};

	it('takes only the known fields', () => {
		expect(parseRunRequest({ ...body, systemPrompt: 'x' })).toEqual({ ok: true, request: body });
	});

	it.each([
		['no test case', { testCases: [] }],
		['a repeated test case', { testCases: [body.testCases[0], body.testCases[0]] }],
		['no version', { prompt: { id: 'p1' } }],
		['no model', { modelId: '' }],
		['a wrong temperature', { temperature: 3 }]
	])('refuses %s', (_, change) => {
		expect(parseRunRequest({ ...body, ...change }).ok).toBe(false);
	});

	const withAdditions = (additions: unknown) => ({
		testCases: [{ ...body.testCases[0], additions }, body.testCases[1]]
	});

	it('takes added values', () => {
		const change = withAdditions({ resume: { source: 'cv' }, job: { text: 'PM' } });
		expect(parseRunRequest({ ...body, ...change })).toEqual({
			ok: true,
			request: { ...body, ...change }
		});
	});

	it('accepts 200,000 typed characters in all, but not one more', () => {
		const parse = (length: number) =>
			parseRunRequest({ ...body, ...withAdditions({ job: { text: '語'.repeat(length) } }) });
		expect(parse(200_000).ok).toBe(true);
		expect(parse(200_001)).toEqual({ ok: false, message: ADDED_TEXT_TOO_LONG });
	});

	it('refuses added values that it cannot read', () => {
		expect(parseRunRequest({ ...body, ...withAdditions({ job: 'PM' }) }).ok).toBe(false);
	});

	it('finds what changed since the dialog loaded', () => {
		const prompt = { id: 'p1', updatedAt: new Date(DATE) };
		const testCases = body.testCases.map(({ id }) => ({ id, updatedAt: new Date(DATE) }));
		expect(findChanges(body, { prompt, testCases })).toBeNull();

		const edited = { ...testCases[0], updatedAt: new Date(0) };
		expect(findChanges(body, { prompt: undefined, testCases: [edited] })).toEqual({
			prompt: 'deleted',
			changedIds: ['t1'],
			deletedIds: ['t2']
		});
	});
});

it('names up to five test cases with a problem', () => {
	const problems = Array.from({ length: 7 }, (_, i) => ({ name: `Case ${i}`, message: 'No' }));
	expect(describeProblems(problems.slice(0, 1))).toBe('Nothing was sent. "Case 0": No.');
	expect(describeProblems(problems)).toMatch(/"Case 4": No\. 2 more test cases can't be run\.$/);
});

it.each([
	['stopped', null, 2, "You stopped this run. 2 test cases weren't run."],
	['interrupted', null, 1, "The server restarted during this run. 1 test case wasn't run."],
	['failed', 'Rate limit reached.', 0, 'Rate limit reached.']
] as const)('describes a run that was %s', (status, errorMessage, notRun, text) => {
	expect(describeRunEnd({ status, errorMessage, notRun })?.text).toBe(text);
});

it('uses calendar days for start times', () => {
	const now = new Date(2026, 11, 28, 8, 0);
	expect(formatStart(new Date(2026, 11, 27, 23, 50), now)).toMatch(/^Yesterday, /);
	expect(formatStart(new Date(2026, 11, 28, 0, 10), now)).toMatch(/^Today, /);
	expect(formatStart(new Date(2026, 11, 25, 9, 0), now)).toMatch(/^3 days ago, /);
});
