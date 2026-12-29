import type { TestCaseSummary } from '$lib/types/database';
import { isVariableName, listValueNames, tidyInputs, type TestCaseInputs } from './testCaseInputs';
import { findVariables, getValue, type VariableValues } from './variables';

export type MessageKind = TestCaseSummary['messageKind'];

// What the form shows. The text stays when the kind of message changes.
export type InputsDraft = {
	kind: MessageKind;
	text: string;
	names: string[];
	values: VariableValues;
};

export const NEW_INPUTS: TestCaseInputs = { plainText: '', template: null, variableValues: {} };

export function toDraft(inputs: TestCaseInputs): InputsDraft {
	const { plainText, template, variableValues } = inputs;
	return {
		kind: plainText !== null ? 'plain' : template !== null ? 'template' : 'none',
		text: plainText ?? template ?? '',
		names: listValueNames(inputs),
		values: variableValues
	};
}

export function listNeededNames({ kind, text }: InputsDraft): string[] {
	return kind === 'template' ? findVariables(text) : [];
}

export function listDraftNames(draft: InputsDraft): string[] {
	return [...new Set([...listNeededNames(draft), ...draft.names])];
}

export function readDraft(draft: InputsDraft): TestCaseInputs {
	const { kind, text, values } = draft;
	return tidyInputs({
		plainText: kind === 'plain' ? text : null,
		template: kind === 'template' ? text : null,
		variableValues: Object.fromEntries(
			listDraftNames(draft).map((name) => [name, getValue(values, name)])
		)
	});
}

export function findNameError(draft: InputsDraft, name: string): string | null {
	if (!name) return 'Enter a name.';
	if (!isVariableName(name)) {
		return 'Start with a letter, then use only letters, numbers and underscores.';
	}
	return listDraftNames(draft).includes(name) ? 'There is already a value with this name.' : null;
}

export function addNames(draft: InputsDraft, names: string[]): InputsDraft {
	return { ...draft, names: [...new Set([...draft.names, ...names])] };
}

// Also adds the name, so a value typed for a template stays when the template no longer uses it.
export function setDraftValue(draft: InputsDraft, name: string, value: string): InputsDraft {
	return { ...addNames(draft, [name]), values: { ...draft.values, [name]: value } };
}

export function removeName(draft: InputsDraft, name: string): InputsDraft {
	return {
		...draft,
		names: draft.names.filter((other) => other !== name),
		values: Object.fromEntries(Object.entries(draft.values).filter(([other]) => other !== name))
	};
}
