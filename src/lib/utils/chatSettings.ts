export const DEFAULT_SYSTEM_PROMPT = 'You are a helpful assistant. Always respond in English.';
export const TEXT_TOO_LONG = 'Use 20,000 characters or fewer.';

const MAX_TEXT_LENGTH = 20_000;

// An empty system prompt means that none is sent.
export type ChatSettings = { systemPrompt: string };
export type ChatSettingsResult =
	| { ok: true; settings: ChatSettings }
	| { ok: false; message: string };

export function cleanText(text: string): string {
	return text.trim() ? text : '';
}

export function isTextTooLong(text: string): boolean {
	return cleanText(text).length > MAX_TEXT_LENGTH;
}

export function parseChatSettings(input: { systemPrompt?: unknown }): ChatSettingsResult {
	// A tab opened before system prompts existed sends none, and expects the default.
	const { systemPrompt = DEFAULT_SYSTEM_PROMPT } = input;
	if (typeof systemPrompt !== 'string') return { ok: false, message: 'Invalid systemPrompt' };
	if (isTextTooLong(systemPrompt)) return { ok: false, message: TEXT_TOO_LONG };
	return { ok: true, settings: { systemPrompt: cleanText(systemPrompt) } };
}
