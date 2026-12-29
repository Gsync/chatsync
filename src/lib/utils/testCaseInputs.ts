import type { ContentBlock } from '$lib/types/database';
import {
	findVariables,
	getValue,
	isFilledTooLong,
	MAX_FILLED_LENGTH,
	sortNames,
	type VariableValues
} from './variables';

const MAX_INPUT_LENGTH = 200_000;
export const INPUTS_TOO_LONG =
	'Use 200,000 characters or fewer for the message and all values together.';
export const FILLED_TOO_LONG = 'The message is too long once its variables are filled in.';

// Plain text is sent as typed. A template is filled in. Without either, a prompt gives the message.
export type TestCaseInputs = {
	plainText: string | null;
	template: string | null;
	variableValues: VariableValues;
};

export type InputField = 'message' | 'values';
export type InputsResult =
	| { ok: true; inputs: TestCaseInputs }
	| { ok: false; field: InputField; message: string };

// A match with another value of the test case, or new text.
export type Addition = { source: string } | { text: string };
export type Additions = Readonly<Record<string, Addition>>;
export type ValuesResult = { ok: true; values: VariableValues } | { ok: false; message: string };

// The template's order first, because jsonb doesn't keep one. Then the values it doesn't use.
export function listValueNames({ template, variableValues }: TestCaseInputs): string[] {
	const names = Object.keys(variableValues);
	const used = findVariables(template ?? '').filter((name) => names.includes(name));
	return [...used, ...sortNames(names.filter((name) => !used.includes(name)))];
}

// For a saved message or reply.
export function getBlocksText(blocks: ContentBlock[]): string {
	return blocks
		.filter((block) => block.type === 'text')
		.map((block) => block.text)
		.join('\n');
}

function fail(field: InputField, message: string): InputsResult {
	return { ok: false, field, message };
}

export function isVariableName(name: string): boolean {
	return findVariables(`{{${name}}}`)[0] === name;
}

function toEntries(value: unknown): [string, unknown][] | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const entries = Object.entries(value);
	return entries.every(([name]) => isVariableName(name)) ? entries : null;
}

function parseValues(value: unknown): VariableValues | null {
	const entries = toEntries(value);
	if (!entries?.every((entry): entry is [string, string] => typeof entry[1] === 'string')) {
		return null;
	}
	return Object.fromEntries(entries.filter(([, text]) => text.trim()));
}

// Null means that this kind of message wasn't chosen. Anything but text counts as blank.
function parseMessage(value: unknown): string | null {
	if (value === undefined || value === null) return null;
	return typeof value === 'string' ? value.trim() : '';
}

export function checkInputs(inputs: TestCaseInputs): InputsResult {
	const { plainText, template, variableValues } = inputs;
	const texts = [plainText ?? '', template ?? '', ...Object.values(variableValues)];
	const length = texts.reduce((total, text) => total + text.length, 0);
	if (length > MAX_INPUT_LENGTH) return fail('values', INPUTS_TOO_LONG);
	if (template && isFilledTooLong({ template, values: variableValues })) {
		return fail('message', FILLED_TOO_LONG);
	}
	return { ok: true, inputs };
}

export function parseInputs(input: Record<string, unknown>): InputsResult {
	const plainText = parseMessage(input.plainText);
	const template = parseMessage(input.template);
	const variableValues = parseValues(input.variableValues);
	if (!variableValues) return fail('values', 'A value has an invalid name or is not text.');
	if (plainText !== null && template !== null) {
		return fail('message', 'Choose plain text or a template, not both.');
	}
	if (plainText === '' || template === '') {
		return fail('message', 'Enter a message, or choose "No message".');
	}
	if (template !== null && findVariables(template).length === 0) {
		return fail('message', 'Add a variable such as {{name}}, or choose "Plain text".');
	}
	const hasMessage = plainText !== null || template !== null;
	if (!hasMessage && Object.keys(variableValues).length === 0) {
		return fail('values', 'Add a message or at least one value.');
	}
	return checkInputs({ plainText, template, variableValues });
}

// The form's inputs as they would be saved, without checking them.
export function tidyInputs({
	plainText,
	template,
	variableValues
}: TestCaseInputs): TestCaseInputs {
	const filled = Object.entries(variableValues).filter(([, text]) => text.trim());
	return {
		plainText: plainText?.trim() ?? null,
		template: template?.trim() ?? null,
		variableValues: Object.fromEntries(filled)
	};
}

function hasSameValues(a: VariableValues, b: VariableValues): boolean {
	const names = Object.keys(a);
	if (names.length !== Object.keys(b).length) return false;
	return names.every((name) => Object.hasOwn(b, name) && a[name] === b[name]);
}

export function haveInputsChanged(current: TestCaseInputs, original: TestCaseInputs): boolean {
	return (
		current.plainText !== original.plainText ||
		current.template !== original.template ||
		!hasSameValues(current.variableValues, original.variableValues)
	);
}

function parseAddition(value: unknown): Addition | null {
	const { source, text } = (value ?? {}) as { source?: unknown; text?: unknown };
	if (typeof source === 'string' && text === undefined) return { source };
	if (typeof text === 'string' && source === undefined) return { text };
	return null;
}

export function parseAdditions(value: unknown): Additions | null {
	const entries = toEntries(value)?.map(([name, item]) => [name, parseAddition(item)] as const);
	if (!entries || entries.some(([, addition]) => addition === null)) return null;
	return Object.fromEntries(entries) as Additions;
}

export function mergeValues(values: VariableValues, additions: Additions): ValuesResult {
	const added = Object.entries(additions).map(([name, addition]) => {
		const text = 'source' in addition ? getValue(values, addition.source) : addition.text;
		return [name, text] as const;
	});
	// Checked before reading the texts, because many matches can use the same long value.
	const length = added.reduce((total, [, text]) => total + text.length, 0);
	if (length > MAX_FILLED_LENGTH) return { ok: false, message: FILLED_TOO_LONG };
	const blank = added.find(([, text]) => !text.trim());
	if (blank) return { ok: false, message: `Missing value for ${blank[0]}` };
	return { ok: true, values: { ...values, ...Object.fromEntries(added) } };
}
