import { describe, expect, it } from 'vitest';
import type { Prompt, TestCaseSummary } from '$lib/types/database';
import {
	createRunSetup,
	explainMisfit,
	findMissingStep,
	findOptionChanges,
	getAdditions,
	refreshRunSetup,
	selectTestCases,
	setAddition,
	setTicked,
	toSentTestCases,
	toVersion,
	type RunOptions
} from './runSetup';

const DATE = new Date('2026-12-28T10:00:00Z');

function prompt(id: string, userMessage: string): Prompt {
	const texts = { name: id, systemPrompt: 'Review', userMessage };
	return { id, projectId: 'p', ...texts, createdAt: DATE, updatedAt: DATE };
}

function testCase(
	id: string,
	variableNames: string[],
	createdAt = DATE,
	updatedAt = DATE
): TestCaseSummary {
	const message = { messageKind: 'template' as const, templateNames: variableNames };
	const dates = { createdAt, updatedAt };
	return { id, datasetId: 'd', name: id, note: '', variableNames, ...message, ...dates };
}

const CV = prompt('cv', '{{cv}}');
const JOB = prompt('job', '{{cv}} {{job}}');
const FIXED = prompt('fixed', 'Hello');
const OPTIONS: RunOptions = {
	prompts: [CV, JOB, FIXED],
	testCases: [testCase('a', ['cv', 'job']), testCase('b', ['cv']), testCase('c', ['cv', 'job'])],
	lastRun: null,
	activeRun: null
};
const LAST_RUN = {
	promptId: 'cv',
	userMessage: '{{cv}}',
	modelId: 'm',
	temperature: 0.2,
	startedAt: new Date('2026-12-28T11:00:00Z'),
	testCaseIds: ['a', 'b']
};
const ids = (list: { id: string }[]): string[] => list.map(({ id }) => id);
const chosen = (setup: ReturnType<typeof createRunSetup>, options = OPTIONS): string[] =>
	ids(selectTestCases(setup, options).chosen);

describe('test cases', () => {
	it('ticks all that fit on the first run', () => {
		const setup = createRunSetup(OPTIONS);
		expect(chosen(setup)).toEqual([]);
		expect(chosen({ ...setup, promptId: 'cv' })).toEqual(['a', 'b', 'c']);
		expect(chosen({ ...setup, promptId: 'job' })).toEqual(['a', 'c']);
		expect(chosen({ ...setup, promptId: 'fixed' })).toEqual([]);
	});

	it('starts with the last run and what was added since', () => {
		const added = testCase('new', ['cv'], new Date('2026-12-28T12:00:00Z'));
		const options = {
			...OPTIONS,
			testCases: [added, ...OPTIONS.testCases],
			lastRun: LAST_RUN
		};
		const setup = createRunSetup(options);
		expect(setup).toMatchObject({ promptId: 'cv', modelId: 'm', temperature: 0.2 });
		expect(chosen(setup, options)).toEqual(['new', 'a', 'b']);
		expect([...setup.newIds]).toEqual(['new']);
	});

	it('keeps what the user unticked when the prompt changes', () => {
		const first = { ...createRunSetup(OPTIONS), promptId: 'cv' };
		const unticked = setTicked(first, ['a', 'b'], false);
		expect(chosen({ ...unticked, promptId: 'job' })).toEqual(['c']);
		expect(chosen(unticked)).toEqual(['c']);
		expect(chosen(first)).toEqual(['a', 'b', 'c']);
	});
});

it.each([
	['no prompt and no model', { promptId: '', modelId: '' }, 'Choose a prompt and a model.'],
	['no prompt', { promptId: '' }, 'Choose a prompt.'],
	['a deleted prompt', { promptId: 'gone' }, 'Choose a prompt.'],
	['a prompt that uses nothing', { promptId: 'fixed' }, "This prompt can't be run."],
	['a model that is gone', { modelId: 'gone' }, 'Choose a model.'],
	['a wrong temperature', { temperature: 3 }, 'Check the temperature.'],
	['an unreadable temperature', { isTemperatureUnreadable: true }, 'Check the temperature.'],
	['nothing ticked', { ticked: new Set<string>() }, 'Choose at least one test case.'],
	['everything', {}, null]
])('says what is missing with %s', (_, change, expected) => {
	const setup = { ...createRunSetup(OPTIONS), promptId: 'cv', modelId: 'm', ...change };
	expect(findMissingStep(setup, { options: OPTIONS, modelIds: ['m'] })).toBe(expected);
});

it('says when no test case fits', () => {
	const options = { ...OPTIONS, testCases: [testCase('b', ['cv'])] };
	const setup = { ...createRunSetup(options), promptId: 'job', modelId: 'm' };
	expect(findMissingStep(setup, { options, modelIds: ['m'] })).toBe(
		'No test case fits this prompt.'
	);
});

it("names what is missing when only the test cases' own messages are used", () => {
	const incomplete = { ...testCase('a', []), templateNames: ['cv'] };
	expect(explainMisfit(prompt('system', ''), [incomplete])).toBe(
		'No test case has a value for every variable in its own message. Missing: {{cv}}.'
	);
});

it('names what changed, and ticks nothing that the user has not seen', () => {
	const before = OPTIONS;
	const after = {
		...OPTIONS,
		testCases: [testCase('other', ['cv']), OPTIONS.testCases[0], OPTIONS.testCases[2]]
	};
	const changes = { prompt: 'changed' as const, changedIds: ['a'], deletedIds: ['b'] };
	const setup = { ...createRunSetup(before), promptId: 'cv' };
	const next = refreshRunSetup(setup, { before, after, changes });
	expect(next.notice).toEqual([
		'The prompt "cv" was changed.',
		'The test case "a" was changed.',
		'The test case "b" was deleted.'
	]);
	expect([...next.changedIds]).toEqual(['a']);
	expect([...next.newIds]).toEqual(['other']);
	expect(chosen(next, after)).toEqual(['a', 'c']);
});

describe('the next run', () => {
	const EDITED = new Date('2026-12-28T12:00:00Z');
	const lastRun = {
		...LAST_RUN,
		promptId: 'job',
		userMessage: '{{cv}} {{job}}',
		testCaseIds: ['a']
	};
	const open = (testCases: TestCaseSummary[], last = lastRun) => {
		const options = { ...OPTIONS, testCases, lastRun: last };
		return { options, setup: createRunSetup(options) };
	};
	const A = testCase('a', ['cv', 'job']);

	it('sends a completed test case, and keeps the other incomplete one ticked', () => {
		const completed = testCase('b', ['cv', 'job'], DATE, EDITED);
		const { options, setup } = open([A, completed, testCase('c', ['cv'])]);
		expect([...setup.ticked].sort()).toEqual(['a', 'b', 'c']);
		expect([...setup.editedIds]).toEqual(['b']);
		expect(chosen(setup, options)).toEqual(['a', 'b']);
	});

	it('leaves out what the user left out, and then also what did not fit', () => {
		const { setup } = open([A, testCase('b', ['cv', 'job']), testCase('c', ['cv'])]);
		expect([...setup.ticked]).toEqual(['a']);
	});

	it('ticks a case with an added value again, but does not send it', () => {
		const { options, setup } = open([testCase('a', ['cv'])]);
		expect([...setup.ticked]).toEqual(['a']);
		expect(chosen(setup, options)).toEqual([]);
	});
});

describe('added values', () => {
	const match = { testCaseId: 'b', name: 'job', addition: { source: 'cv' } };
	const job = setAddition({ ...createRunSetup(OPTIONS), promptId: 'job' }, match);

	it('make a test case fit, only for the prompt they were added for', () => {
		expect(chosen(job)).toEqual(['a', 'b', 'c']);
		const other = prompt('job2', '{{cv}} {{job}}');
		const options = { ...OPTIONS, prompts: [...OPTIONS.prompts, other] };
		expect(chosen({ ...job, promptId: 'job2' }, options)).toEqual(['a', 'c']);
		expect(chosen({ ...job, promptId: 'job' }, options)).toEqual(['a', 'b', 'c']);
	});

	it('do not count while they are blank', () => {
		const blank = setAddition(job, { ...match, addition: { text: ' ' } });
		expect(chosen(blank)).toEqual(['a', 'c']);
	});

	it('are sent only with the test cases that need them', () => {
		expect(toSentTestCases(job, OPTIONS)).toEqual([
			toVersion(OPTIONS.testCases[0]),
			{ ...toVersion(OPTIONS.testCases[1]), additions: { job: { source: 'cv' } } },
			toVersion(OPTIONS.testCases[2])
		]);
	});

	const changes = { prompt: null, changedIds: ['b'], deletedIds: [] };
	const refresh = (names: string[]) => {
		const testCases = OPTIONS.testCases.map((c) => (c.id === 'b' ? testCase('b', names) : c));
		return refreshRunSetup(job, { before: OPTIONS, after: { ...OPTIONS, testCases }, changes });
	};

	it('stay after a refresh while the field is missing and the source exists', () => {
		expect(getAdditions(refresh(['cv', 'more']), 'b')).toEqual({ job: { source: 'cv' } });
	});

	it.each([
		['the test case now has the value', ['cv', 'job']],
		['the source is gone', ['more']]
	])('are dropped and named when %s', (_, names) => {
		const next = refresh(names);
		expect(getAdditions(next, 'b')).toEqual({});
		expect(next.notice).toContain('The value you added for job in "b" was removed.');
	});
});

it('finds every change since the dialog opened', () => {
	const updatedAt = new Date('2026-12-28T12:00:00Z');
	const [a, b] = OPTIONS.testCases;
	const prompts = [{ ...JOB, updatedAt }];
	const after = { ...OPTIONS, prompts, testCases: [a, { ...b, updatedAt }] };
	expect(findOptionChanges(JOB, { before: OPTIONS, after })).toEqual({
		prompt: 'changed',
		changedIds: ['b'],
		deletedIds: ['c']
	});
});
