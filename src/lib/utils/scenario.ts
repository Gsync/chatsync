import type { Prompt } from '$lib/types/database';
import { cleanText } from './chatSettings';
import type { TestCaseInputs } from './testCaseInputs';
import { findVariables, type FilledTemplate, type VariableValues } from './variables';

// Everything the Playground is filled in with. An empty system prompt means none was sent.
export type Scenario = {
	systemPrompt: string;
	// The text of the message box. Empty if the test case has only values.
	template: string;
	// The text is sent as typed, even if it has variables. Required, so no caller can forget it.
	isPlainText: boolean;
	values: VariableValues;
	temperature: number | null;
	// Null means that the test case was made by hand.
	modelId: string | null;
	modelName: string | null;
};
export type ScenarioLabel = { name: string; datasetName: string };
export type UsedPrompt = Pick<Prompt, 'id' | 'systemPrompt' | 'userMessage'>;
export type OpenedTestCase = {
	id: string;
	datasetId: string;
	updatedAt: string;
	// As saved now, to tell which values the user changed.
	values: VariableValues;
};
// Shown for context only. It is never sent.
export type ReferenceReply = {
	title: 'Original reply' | 'Reply in this run';
	modelName: string;
	reply: string;
	isCut: boolean;
	inputs: TestCaseInputs;
};
// Null prompts means that they haven't loaded.
export type OpenedScenario = {
	scenario: Scenario;
	label: ScenarioLabel;
	prompts: Prompt[] | null;
	// Only a run knows which prompt it used. Its texts are the run's own copies.
	usedPrompt?: UsedPrompt;
	// Only for a test case, because a run is a record that can't be changed.
	testCase?: OpenedTestCase;
	reference?: ReferenceReply;
};

type PromptNote = 'none' | 'several' | 'changed';
type PromptMatch = { selected: Prompt | null; note: PromptNote | null };

// What the line above the message box shows, and which text counts as untouched.
export type ScenarioSource = {
	scenario: Scenario;
	label: ScenarioLabel;
	promptNote: PromptNote | null;
	hasChosenModel: boolean;
	hasSent: boolean;
	// The messages and values filled in for the user since the last send. Text that still matches is
	// untouched.
	filledIn: FilledTemplate[];
	testCase?: OpenedTestCase;
	reference?: ReferenceReply;
};
export type SourceNote = { text: string; isWarning: boolean };

const PROMPT_NOTES: Record<PromptNote, string> = {
	none: 'No saved prompt matches this original text. To update one, pick it before editing.',
	several: 'Several saved prompts match. Pick one before editing if you want to update it.',
	changed:
		'The prompt of this run was changed or deleted since. To update one, pick it before editing.'
};

export function matchPrompt(
	prompts: Prompt[] | null,
	{ systemPrompt, template, isPlainText }: Scenario
): PromptMatch {
	if (!prompts) return { selected: null, note: null };
	const sameSystem = prompts.filter((prompt) => prompt.systemPrompt === cleanText(systemPrompt));
	const sameBoth = sameSystem.filter(
		({ userMessage }) =>
			userMessage.trim() === template.trim() &&
			(!isPlainText || findVariables(userMessage).length === 0)
	);
	const matches = sameBoth.length > 0 ? sameBoth : sameSystem.filter((p) => !p.userMessage);
	if (matches.length === 1) return { selected: matches[0], note: null };
	return { selected: null, note: matches.length === 0 ? 'none' : 'several' };
}

// Never looks for another prompt with the same text.
function matchUsedPrompt(prompts: Prompt[], used: UsedPrompt): PromptMatch {
	const current = prompts.find(({ id }) => id === used.id);
	const isSame =
		current?.systemPrompt === used.systemPrompt && current?.userMessage === used.userMessage;
	return current && isSame
		? { selected: current, note: null }
		: { selected: null, note: 'changed' };
}

export function selectPrompt({ scenario, prompts, usedPrompt }: OpenedScenario): PromptMatch {
	const isManual = !usedPrompt && scenario.modelId === null;
	if (!prompts || isManual) return { selected: null, note: null };
	return usedPrompt ? matchUsedPrompt(prompts, usedPrompt) : matchPrompt(prompts, scenario);
}

// A pane stays empty when the other panes have every model. A model the user chose twice is kept.
export function fillEmptyPanes(panes: string[], availableIds: string[]): string[] {
	return panes.reduce<string[]>((filled, id) => {
		const free = availableIds.find((other) => !filled.includes(other) && !panes.includes(other));
		return [...filled, id || (free ?? '')];
	}, []);
}

// The first pane keeps a repeated model. A later one gets a model no other pane has, if there is one.
function replaceRepeats(panes: string[], availableIds: string[]): string[] {
	return panes.reduce<string[]>((kept, id) => {
		if (!kept.includes(id)) return [...kept, id];
		const free = availableIds.find((other) => !kept.includes(other) && !panes.includes(other));
		return [...kept, free ?? id];
	}, []);
}

export function placeOriginalModel(input: {
	panes: string[];
	originalId: string;
	availableIds: string[];
}): string[] {
	const { panes, originalId, availableIds } = input;
	const isNeeded = availableIds.includes(originalId) && !panes.includes(originalId);
	return replaceRepeats(isNeeded ? [originalId, ...panes.slice(1)] : panes, availableIds);
}

// Null means that the models haven't loaded.
export function getSourceNotes(
	{ scenario, promptNote, hasChosenModel }: ScenarioSource,
	availableIds: string[] | null
): SourceNote[] {
	const { modelId, modelName } = scenario;
	const isMissing =
		availableIds !== null && modelId !== null && !hasChosenModel && !availableIds.includes(modelId);
	const notes: SourceNote[] = [];
	if (isMissing) {
		const text = `The original model, ${modelName}, isn't available.`;
		notes.push({ text, isWarning: true });
	}
	if (promptNote) notes.push({ text: PROMPT_NOTES[promptNote], isWarning: false });
	return notes;
}
