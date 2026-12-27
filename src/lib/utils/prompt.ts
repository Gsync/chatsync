import type { Prompt } from '$lib/types/database';
import { cleanText, isTextTooLong, TEXT_TOO_LONG } from './chatSettings';
import { parseName } from './project';

export type PromptValues = { name: string; systemPrompt: string; userMessage: string };
export type PromptErrors = { name: string | null; text: string | null };
export type PromptResult = { ok: true; values: PromptValues } | { ok: false; errors: PromptErrors };

// What the prompt dialog opens with. Without a target, saving creates a prompt.
export type PromptDraft = {
	title: string;
	projectId: string;
	target: Prompt | null;
	values: PromptValues;
	isCopied: boolean;
};

export const EMPTY_PROMPT: PromptValues = { name: '', systemPrompt: '', userMessage: '' };
export const PROMPT_NAME_TAKEN = 'This project already has a prompt with this name.';

function findTextError(systemPrompt: string, userMessage: string): string | null {
	if (!systemPrompt && !userMessage) return 'Add a system prompt or a user message.';
	return isTextTooLong(systemPrompt) || isTextTooLong(userMessage) ? TEXT_TOO_LONG : null;
}

export function parsePrompt(input: Partial<Record<keyof PromptValues, unknown>>): PromptResult {
	const parsedName = parseName(input.name, 'Enter a prompt name.');
	const systemPrompt = typeof input.systemPrompt === 'string' ? cleanText(input.systemPrompt) : '';
	const userMessage = typeof input.userMessage === 'string' ? cleanText(input.userMessage) : '';
	const textError = findTextError(systemPrompt, userMessage);

	if (parsedName.ok && !textError) {
		return { ok: true, values: { name: parsedName.name, systemPrompt, userMessage } };
	}
	const nameError = parsedName.ok ? null : parsedName.message;
	return { ok: false, errors: { name: nameError, text: textError } };
}
