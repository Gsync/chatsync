import { cleanText, DEFAULT_SYSTEM_PROMPT, isTextTooLong } from './chatSettings';

export type ChatSetup = {
	systemPrompt: string;
	message: string;
	// The one last saved with a chat, so replacing it loses nothing.
	savedSystemPrompt: string | null;
};

export const NEW_SETUP: ChatSetup = {
	systemPrompt: DEFAULT_SYSTEM_PROMPT,
	message: '',
	savedSystemPrompt: null
};

export type SetupField = 'system-prompt';

export function losesSystemPrompt(setup: ChatSetup, next: string): boolean {
	const current = cleanText(setup.systemPrompt);
	if (!current) return false;
	return ![DEFAULT_SYSTEM_PROMPT, setup.savedSystemPrompt, next].includes(current);
}

export function openChatSetup(setup: ChatSetup, systemPrompt: string): ChatSetup {
	return { ...setup, systemPrompt, savedSystemPrompt: systemPrompt };
}

export function findInvalidField(setup: ChatSetup): SetupField | null {
	return isTextTooLong(setup.systemPrompt) ? 'system-prompt' : null;
}
