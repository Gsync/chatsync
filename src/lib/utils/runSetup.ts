import type { Prompt, TestCaseSummary } from '$lib/types/database';
import { isTemperatureValid } from './chatSettings';
import {
	findMissingNames,
	findNeededNames,
	fitsPrompt,
	MESSAGE_NEEDED,
	needsMessage,
	usesTestCase,
	type RunChanges,
	type VersionedId
} from './run';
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
	// Left out of the last run because they didn't fit its prompt.
	unfitBeforeIds: ReadonlySet<string>;
	changedIds: ReadonlySet<string>;
	notice: string[];
};

const toIds = (list: { id: string }[]): string[] => list.map(({ id }) => id);

// Dates arrive from the API as text.
export function toVersion(item: { id: string; updatedAt: Date | string }): VersionedId {
	return { id: item.id, updatedAt: new Date(item.updatedAt).toISOString() };
}

export function createRunSetup({ testCases, lastRun }: RunOptions): RunSetup {
	const none = new Set<string>();
	const base = { isTemperatureUnreadable: false, changedIds: none, notice: [] };
	if (!lastRun) {
		const ticked = new Set(toIds(testCases));
		const choices = { promptId: '', modelId: '', temperature: null };
		return { ...base, ...choices, ticked, newIds: none, unfitBeforeIds: none };
	}
	const { promptId, userMessage, modelId, temperature, startedAt, testCaseIds } = lastRun;
	const lastStart = new Date(startedAt).getTime();
	const isAdded = ({ createdAt }: TestCaseSummary) => new Date(createdAt).getTime() > lastStart;
	const newIds = new Set(toIds(testCases.filter(isAdded)));
	const older = testCases.filter((testCase) => !isAdded(testCase));
	const lastPrompt = { systemPrompt: '', userMessage };
	const unfit = toIds(older.filter((item) => !fitsPrompt(lastPrompt, item)));
	// If the last run left out any that fit, the user wanted only some of them.
	const usedAllThatFit = older.every(({ id }) => testCaseIds.includes(id) || unfit.includes(id));
	return {
		...base,
		promptId,
		modelId,
		temperature,
		ticked: new Set([...testCaseIds, ...newIds, ...(usedAllThatFit ? unfit : [])]),
		newIds,
		unfitBeforeIds: new Set(unfit)
	};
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
	const fitting = options.testCases.filter((item) => fitsPrompt(prompt, item));
	return { fitting, chosen: fitting.filter(({ id }) => setup.ticked.has(id)) };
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

function findUnusedNames(prompt: Prompt, testCase: TestCaseSummary): string[] {
	const needed = findNeededNames(prompt, testCase);
	return testCase.variableNames.filter((name) => !needed.includes(name));
}

export function describeUnusedVariables(
	prompt: Prompt,
	testCases: TestCaseSummary[]
): string | null {
	const unused = listVariables(testCases.flatMap((item) => findUnusedNames(prompt, item)));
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
	return chosen.length > 0 ? null : 'Choose at least one test case.';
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

export function refreshRunSetup(
	setup: RunSetup,
	{ before, after, changes }: { before: RunOptions; after: RunOptions; changes: RunChanges }
): RunSetup {
	const known = new Set(toIds(before.testCases));
	const unseen = toIds(after.testCases).filter((id) => !known.has(id));
	return {
		...setTicked(setup, unseen, false),
		newIds: new Set([...setup.newIds, ...unseen]),
		changedIds: new Set(changes.changedIds),
		notice: describeChanges(changes, before, setup.promptId)
	};
}
