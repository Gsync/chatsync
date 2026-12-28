import { expect, it } from 'vitest';
import type { Prompt } from '$lib/types/database';
import {
	getSourceNotes,
	matchPrompt,
	placeOriginalModel,
	type Scenario,
	type ScenarioSource
} from './scenario';

const SCENARIO: Scenario = {
	systemPrompt: 'Review',
	template: 'Check {{cv}}',
	values: { cv: 'Priya' },
	temperature: 0.2,
	modelId: 'd',
	modelName: 'DeepSeek Chat'
};

function prompt(id: string, systemPrompt: string, userMessage: string): Prompt {
	const date = new Date(0);
	return {
		id,
		projectId: 'p1',
		name: id,
		systemPrompt,
		userMessage,
		createdAt: date,
		updatedAt: date
	};
}

const BOTH = prompt('both', 'Review', '\nCheck {{cv}} ');
const SYSTEM_ONLY = prompt('system', 'Review', '');
const OTHER_MESSAGE = prompt('other', 'Review', 'Something else');

it.each([
	['one with both texts', [BOTH, SYSTEM_ONLY, OTHER_MESSAGE], 'both', null],
	['one with only the system prompt', [SYSTEM_ONLY, OTHER_MESSAGE], 'system', null],
	['two with both texts', [BOTH, { ...BOTH, id: 'copy' }], undefined, 'several'],
	[
		'two with only the system prompt',
		[SYSTEM_ONLY, { ...SYSTEM_ONLY, id: 'copy' }],
		undefined,
		'several'
	],
	['none', [OTHER_MESSAGE], undefined, 'none'],
	['a list that has not loaded', null, undefined, null]
])('matches %s', (_, prompts, id, note) => {
	const match = matchPrompt(prompts, SCENARIO);
	expect(match.selected?.id).toBe(id);
	expect(match.note).toBe(note);
});

it.each([
	['is in no pane', ['a', 'b'], ['a', 'b', 'c', 'd'], ['d', 'b']],
	['is in none of three panes', ['a', 'b', 'c'], ['a', 'b', 'c', 'd'], ['d', 'b', 'c']],
	['is in pane 2', ['a', 'd'], ['a', 'b', 'c', 'd'], ['a', 'd']],
	['is in both panes', ['d', 'd'], ['a', 'd'], ['d', 'a']],
	['is the only model', ['d', 'd'], ['d'], ['d', 'd']],
	['is not available', ['a', 'b'], ['a', 'b'], ['a', 'b']],
	['is not available and two panes match', ['a', 'a', 'b'], ['a', 'b', 'c'], ['a', 'c', 'b']]
])('places the models when the original %s', (_, panes, availableIds, expected) => {
	expect(placeOriginalModel({ panes, availableIds, originalId: 'd' })).toEqual(expected);
});

const SOURCE: ScenarioSource = {
	scenario: SCENARIO,
	label: { name: 'Career gap', datasetName: 'Resumes' },
	promptNote: null,
	hasChosenModel: false,
	hasSent: false,
	filledIn: []
};

it.each([
	['the models have not loaded', SOURCE, null, 0],
	['the original model is available', SOURCE, ['d'], 0],
	['the original model is missing', SOURCE, ['a'], 1],
	['the user chose a model', { ...SOURCE, hasChosenModel: true }, ['a'], 0],
	['no prompt matches either', { ...SOURCE, promptNote: 'none' as const }, ['a'], 2]
])('has the right number of notes when %s', (_, source, availableIds, count) => {
	expect(getSourceNotes(source, availableIds)).toHaveLength(count);
});
