import type { ContentBlock } from '$lib/types/database';
import type { VariableValues } from './variables';

// Plain text is sent as typed. A template is filled in. Without either, a prompt gives the message.
export type TestCaseInputs = {
	plainText: string | null;
	template: string | null;
	variableValues: VariableValues;
};

// For a saved message or reply.
export function getBlocksText(blocks: ContentBlock[]): string {
	return blocks
		.filter((block) => block.type === 'text')
		.map((block) => block.text)
		.join('\n');
}
