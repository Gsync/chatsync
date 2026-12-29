import type { Prompt, TestCaseSummary } from '$lib/types/database';
import { isTemperatureValid } from './chatSettings';
import {
	ADDED_TEXT_TOO_LONG,
	findChanges,
	findMissingNames,
	findNeededNames,
	fitsPrompt,
	isAddedTextTooLong,
	MESSAGE_NEEDED,
	needsMessage,
	usesTestCase,
	type RunChanges,
	type SentTestCase,
	type VersionedId
} from './run';
import type { Addition, Additions } from './testCaseInputs';
import { findInvalidVariables, findVariables } from './variables';

export type LastRun = {
	promptId: string;
	// As it was sent, because the prompt can change later.
	userMessage: string;
	modelId: string;
	temperature: number | null;
	startedAt: Date | string;
	testCaseIds: string[];
};
export type ActiveRun = {
	id: string;
	projectId: string;
	projectName: string;
	promptName: string;
	datasetName: string;
};
// Loaded together when the dialog opens, so all parts belong to the same moment.
export type RunOptions = {
	prompts: Prompt[];
	testCases: TestCaseSummary[];
	lastRun: LastRun | null;
	activeRun: ActiveRun | null;
};

// An ID that is no longer available counts as not chosen, so nothing here depends on what loads first.
export type RunSetup = {
	promptId: string;
	modelId: string;
	temperature: number | null;
	isTemperatureUnreadable: boolean;
	// What the user wants. A ticked test case that doesn't fit the prompt isn't sent.
	ticked: ReadonlySet<string>;
	newIds: ReadonlySet<string>;
	// Left out of the last run, and changed since.
	editedIds: ReadonlySet<string>;
	// Left out of the last run because they didn't fit its prompt.
	unfitBeforeIds: ReadonlySet<string>;
	changedIds: ReadonlySet<string>;
	// Values for this run only, by prompt and test case.
	additions: Readonly<Record<string, Additions>>;
	notice: string[];
};

const toIds = (list: { id: string }[]): string[] => list.map(({ id }) => id);

// Dates arrive from the API as text.
export function toVersion(item: { id: string; updatedAt: Date | string }): VersionedId {
	return { id: item.id, updatedAt: new Date(item.updatedAt).toISOString() };
}

export function createRunSetup({ testCases, lastRun }: RunOptions): RunSetup {
	const none = new Set<string>();
	const base = { isTemperatureUnreadable: false, changedIds: none, additions: {}, notice: [] };
	if (!lastRun) {
		const ticked = new Set(toIds(testCases));
		const choices = { promptId: '', modelId: '', temperature: null };
		return { ...base, ...choices, ticked, newIds: none, editedIds: none, unfitBeforeIds: none };
	}
	const { promptId, userMessage, modelId, temperature, startedAt, testCaseIds } = lastRun;
	const lastStart = new Date(startedAt).getTime();
	const isAfterStart = (date: Date | string) => new Date(date).getTime() > lastStart;
	const added = testCases.filter(({ createdAt }) => isAfterStart(createdAt));
	const notUsed = testCases.filter(
		(testCase) => !added.includes(testCase) && !testCaseIds.includes(testCase.id)
	);
	// The user can't have left out what they changed afterwards.
	const edited = notUsed.filter(({ updatedAt }) => isAfterStart(updatedAt));
	const unchanged = notUsed.filter((testCase) => !edited.includes(testCase));
	const lastPrompt = { systemPrompt: '', userMessage };
	const unfit = unchanged.filter((testCase) => !fitsPrompt(lastPrompt, testCase));
	// If one of them did fit, the user wanted only some of the test cases.
	const usedAllThatFit = unfit.length === unchanged.length;
	const next = [...added, ...edited, ...(usedAllThatFit ? unfit : [])];
	return {
		...base,
		promptId,
		modelId,
		temperature,
		ticked: new Set([...testCaseIds, ...toIds(next)]),
		newIds: new Set(toIds(added)),
		editedIds: new Set(toIds(edited)),
		unfitBeforeIds: new Set(toIds(unfit))
	};
}

type AdditionTarget = { testCaseId: string; name: string };

const additionsKey = (promptId: string, testCaseId: string) => `${promptId} ${testCaseId}`;

export function getAdditions({ promptId, additions }: RunSetup, testCaseId: string): Additions {
	return additions[additionsKey(promptId, testCaseId)] ?? {};
}

// Null removes it.
export function setAddition(
	setup: RunSetup,
	{ testCaseId, name, addition }: AdditionTarget & { addition: Addition | null }
): RunSetup {
	const { [name]: _, ...others } = getAdditions(setup, testCaseId);
	const next = addition ? { ...others, [name]: addition } : others;
	const key = additionsKey(setup.promptId, testCaseId);
	return { ...setup, additions: { ...setup.additions, [key]: next } };
}

// Blank text stays in its field, but doesn't count as a value.
function hasContent(addition: Addition): boolean {
	return 'source' in addition || addition.text.trim() !== '';
}

export function keepFilled(additions: Additions): Additions {
	return Object.fromEntries(Object.entries(additions).filter(([, item]) => hasContent(item)));
}

export function withAdditions(testCase: TestCaseSummary, additions: Additions): TestCaseSummary {
	const added = Object.keys(keepFilled(additions));
	return { ...testCase, variableNames: [...testCase.variableNames, ...added] };
}

export function findPrompt({ promptId }: RunSetup, { prompts }: RunOptions): Prompt | null {
	return prompts.find(({ id }) => id === promptId) ?? null;
}

export function selectTestCases(
	setup: RunSetup,
	options: RunOptions
): { fitting: TestCaseSummary[]; chosen: TestCaseSummary[] } {
	const prompt = findPrompt(setup, options);
	if (!prompt) return { fitting: [], chosen: [] };
	const fitting = options.testCases.filter((testCase) =>
		fitsPrompt(prompt, withAdditions(testCase, getAdditions(setup, testCase.id)))
	);
	return { fitting, chosen: fitting.filter(({ id }) => setup.ticked.has(id)) };
}

export function toSentTestCases(setup: RunSetup, options: RunOptions): SentTestCase[] {
	return selectTestCases(setup, options).chosen.map((testCase) => {
		const additions = keepFilled(getAdditions(setup, testCase.id));
		const hasAdditions = Object.keys(additions).length > 0;
		return { ...toVersion(testCase), ...(hasAdditions && { additions }) };
	});
}

const listVariables = (names: string[]): string =>
	[...new Set(names)].map((name) => `{{${name}}}`).join(', ');

// For a prompt without a user message.
function explainOwnMessages(prompt: Prompt, testCases: TestCaseSummary[]): string {
	if (testCases.every((testCase) => needsMessage(prompt, testCase))) return MESSAGE_NEEDED;
	const missing = listVariables(testCases.flatMap((item) => findMissingNames(prompt, item)));
	return `No test case has a value for every variable in its own message. Missing: ${missing}.`;
}

// Says how to fix a prompt that fits no test case. Null means that at least one fits.
export function explainMisfit(prompt: Prompt, testCases: TestCaseSummary[]): string | null {
	const available = listVariables(testCases.flatMap(({ variableNames }) => variableNames));
	if (usesTestCase(prompt)) {
		if (testCases.some((testCase) => fitsPrompt(prompt, testCase))) return null;
		if (!prompt.userMessage) return explainOwnMessages(prompt, testCases);
		const needed = listVariables(findVariables(prompt.userMessage));
		const reason = `No test case has every variable that this prompt needs: ${needed}.`;
		return available ? `${reason} The test cases have ${available}.` : reason;
	}
	const unused = "This prompt doesn't use anything from the test cases.";
	const [invalid] = findInvalidVariables(prompt.userMessage);
	if (invalid) {
		return `${unused} ${invalid} isn't a valid variable. Its name must start with a letter and have only letters, numbers and underscores.`;
	}
	const misplaced = listVariables(findVariables(prompt.systemPrompt));
	if (misplaced) return `${unused} Move ${misplaced} from the system prompt to the user message.`;
	if (!available) return unused;
	return `${unused} Add a variable that they have to its user message: ${available}.`;
}

// A matched value is sent under another name, so it counts as used.
export function findUnusedNames(
	prompt: Prompt,
	testCase: TestCaseSummary,
	additions: Additions = {}
): string[] {
	const sources = Object.values(additions).map((item) => ('source' in item ? item.source : null));
	const used = [...findNeededNames(prompt, testCase), ...sources];
	return testCase.variableNames.filter((name) => !used.includes(name));
}

export function describeUnusedVariables(
	prompt: Prompt,
	testCases: TestCaseSummary[],
	setup: RunSetup
): string | null {
	const unused = listVariables(
		testCases.flatMap((item) => findUnusedNames(prompt, item, getAdditions(setup, item.id)))
	);
	return unused ? `Not used by this prompt, so not sent: ${unused}.` : null;
}

export function setTicked(setup: RunSetup, ids: string[], isTicked: boolean): RunSetup {
	const others = [...setup.ticked].filter((id) => !ids.includes(id));
	return { ...setup, ticked: new Set(isTicked ? [...others, ...ids] : others) };
}

export function isSetupTemperatureValid(setup: RunSetup): boolean {
	const { temperature, isTemperatureUnreadable } = setup;
	return !isTemperatureUnreadable && (temperature === null || isTemperatureValid(temperature));
}

export function findMissingStep(
	setup: RunSetup,
	{ options, modelIds }: { options: RunOptions; modelIds: string[] }
): string | null {
	const prompt = findPrompt(setup, options);
	const hasModel = modelIds.includes(setup.modelId);
	if (!prompt) return hasModel ? 'Choose a prompt.' : 'Choose a prompt and a model.';
	if (!usesTestCase(prompt)) return "This prompt can't be run.";
	if (!hasModel) return 'Choose a model.';
	if (!isSetupTemperatureValid(setup)) return 'Check the temperature.';
	const { fitting, chosen } = selectTestCases(setup, options);
	if (fitting.length === 0) return 'No test case fits this prompt.';
	if (chosen.length === 0) return 'Choose at least one test case.';
	return isAddedTextTooLong(toSentTestCases(setup, options)) ? ADDED_TEXT_TOO_LONG : null;
}

function describeChanges(changes: RunChanges, before: RunOptions, promptId: string): string[] {
	const nameOf = (list: { id: string; name: string }[], id: string): string =>
		list.find((item) => item.id === id)?.name ?? '';
	const describe = (id: string, change: string): string =>
		`The test case "${nameOf(before.testCases, id)}" was ${change}.`;
	const promptName = nameOf(before.prompts, promptId);
	return [
		...(changes.prompt ? [`The prompt "${promptName}" was ${changes.prompt}.`] : []),
		...changes.changedIds.map((id) => describe(id, 'changed')),
		...changes.deletedIds.map((id) => describe(id, 'deleted'))
	];
}

function isStillNeeded(
	prompt: Prompt,
	testCase: TestCaseSummary,
	[name, addition]: [string, Addition]
): boolean {
	if (!findMissingNames(prompt, testCase).includes(name)) return false;
	return !('source' in addition) || testCase.variableNames.includes(addition.source);
}

type DroppedAddition = AdditionTarget & { promptId: string };

// Covers the additions of every prompt, not only the chosen one.
function dropAdditions(
	{ additions }: RunSetup,
	{ prompts, testCases }: RunOptions
): { additions: RunSetup['additions']; dropped: DroppedAddition[] } {
	const checked = Object.entries(additions).map(([key, current]) => {
		const [promptId, testCaseId] = key.split(' ');
		const prompt = prompts.find(({ id }) => id === promptId);
		const testCase = testCases.find(({ id }) => id === testCaseId);
		const entries = Object.entries(current);
		const kept = entries.filter(
			(entry) => prompt && testCase && isStillNeeded(prompt, testCase, entry)
		);
		const dropped = entries
			.filter((entry) => !kept.includes(entry) && hasContent(entry[1]))
			.map(([name]) => ({ promptId, testCaseId, name }));
		return { key, kept, dropped };
	});
	return {
		additions: Object.fromEntries(checked.map(({ key, kept }) => [key, Object.fromEntries(kept)])),
		dropped: checked.flatMap(({ dropped }) => dropped)
	};
}

// Named from the older options, because the test case can be gone.
function describeDropped(dropped: DroppedAddition[], { testCases }: RunOptions): string[] {
	const lines = dropped.map(({ testCaseId, name }) => {
		const testCase = testCases.find(({ id }) => id === testCaseId);
		return `The value you added for ${name} in "${testCase?.name ?? ''}" was removed.`;
	});
	// Two prompts can lose the same value.
	return [...new Set(lines)];
}

export function refreshRunSetup(
	setup: RunSetup,
	{ before, after, changes }: { before: RunOptions; after: RunOptions; changes: RunChanges }
): RunSetup {
	const known = new Set(toIds(before.testCases));
	const unseen = toIds(after.testCases).filter((id) => !known.has(id));
	const { additions, dropped } = dropAdditions(setup, after);
	return {
		...setTicked(setup, unseen, false),
		newIds: new Set([...setup.newIds, ...unseen]),
		changedIds: new Set(changes.changedIds),
		additions,
		notice: [
			...describeChanges(changes, before, setup.promptId),
			...describeDropped(dropped, before)
		]
	};
}

const NO_CHANGES: RunChanges = { prompt: null, changedIds: [], deletedIds: [] };

// For a refused save. The server names only that test case, but the refresh takes every change.
export function findOptionChanges(
	prompt: Prompt,
	{ before, after }: { before: RunOptions; after: RunOptions }
): RunChanges {
	// Dates arrive from the API as text.
	const toCurrent = ({ id, updatedAt }: { id: string; updatedAt: Date | string }) => ({
		id,
		updatedAt: new Date(updatedAt)
	});
	const seen = { prompt: toVersion(prompt), testCases: before.testCases.map(toVersion) };
	const current = {
		prompt: after.prompts.map(toCurrent).find(({ id }) => id === prompt.id),
		testCases: after.testCases.map(toCurrent)
	};
	return findChanges(seen, current) ?? NO_CHANGES;
}

export function takeSavedTestCase(
	setup: RunSetup,
	{ options, saved }: { options: RunOptions; saved: TestCaseSummary }
): { setup: RunSetup; options: RunOptions } {
	const testCases = options.testCases.map((item) => (item.id === saved.id ? saved : item));
	const after = { ...options, testCases };
	const { additions, dropped } = dropAdditions(setup, after);
	// Those of the chosen prompt were just saved.
	const others = dropped.filter(({ promptId }) => promptId !== setup.promptId);
	return {
		setup: { ...setup, additions, notice: describeDropped(others, options) },
		options: after
	};
}
