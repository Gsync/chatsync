import type { Prompt } from '$lib/types/database';
import { cleanText } from './chatSettings';
import type { FilledTemplate, VariableValues } from './variables';

// Everything the Playground is filled in with. An empty system prompt means none was sent.
export type Scenario = {
	systemPrompt: string;
	template: string;
	values: VariableValues;
	temperature: number | null;
	modelId: string;
	modelName: string;
};
export type ScenarioLabel = { name: string; datasetName: string };
// Null prompts means that they haven't loaded.
export type OpenedScenario = {
	scenario: Scenario;
	label: ScenarioLabel;
	prompts: Prompt[] | null;
};

type PromptNote = 'none' | 'several';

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
};
export type SourceNote = { text: string; isWarning: boolean };

const PROMPT_NOTES: Record<PromptNote, string> = {
	none: 'No saved prompt matches this original text. To update one, pick it before editing.',
	several: 'Several saved prompts match. Pick one before editing if you want to update it.'
};

export function matchPrompt(
	prompts: Prompt[] | null,
	{ systemPrompt, template }: Scenario
): { selected: Prompt | null; note: PromptNote | null } {
	if (!prompts) return { selected: null, note: null };
	const sameSystem = prompts.filter((prompt) => prompt.systemPrompt === cleanText(systemPrompt));
	const sameBoth = sameSystem.filter(({ userMessage }) => userMessage.trim() === template.trim());
	const matches = sameBoth.length > 0 ? sameBoth : sameSystem.filter((p) => !p.userMessage);
	if (matches.length === 1) return { selected: matches[0], note: null };
	return { selected: null, note: matches.length === 0 ? 'none' : 'several' };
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
	const isMissing =
		availableIds !== null && !hasChosenModel && !availableIds.includes(scenario.modelId);
	const notes: SourceNote[] = [];
	if (isMissing) {
		const text = `The original model, ${scenario.modelName}, isn't available.`;
		notes.push({ text, isWarning: true });
	}
	if (promptNote) notes.push({ text: PROMPT_NOTES[promptNote], isWarning: false });
	return notes;
}
