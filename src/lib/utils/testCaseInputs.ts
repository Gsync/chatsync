import type { ContentBlock } from '$lib/types/database';
import { sortNames } from './dataset';
import { findVariables, type VariableValues } from './variables';

// Plain text is sent as typed. A template is filled in. Without either, a prompt gives the message.
export type TestCaseInputs = {
	plainText: string | null;
	template: string | null;
	variableValues: VariableValues;
};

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
