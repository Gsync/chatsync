export const DEFAULT_SYSTEM_PROMPT = 'You are a helpful assistant. Always respond in English.';
export const TEMPERATURE_INVALID = 'Enter a number from 0 to 2.';
export const TEXT_TOO_LONG = 'Use 20,000 characters or fewer.';

const MAX_TEXT_LENGTH = 20_000;
const MAX_TEMPERATURE = 2;

// An empty system prompt means that none is sent. A null temperature means the model's default.
export type ChatSettings = { systemPrompt: string; temperature: number | null };
export type ChatSettingsResult =
	| { ok: true; settings: ChatSettings }
	| { ok: false; message: string };

export function cleanText(text: string): string {
	return text.trim() ? text : '';
}

export function isTextTooLong(text: string): boolean {
	return cleanText(text).length > MAX_TEXT_LENGTH;
}

export function isTemperatureValid(temperature: number): boolean {
	return temperature >= 0 && temperature <= MAX_TEMPERATURE;
}

export function parseChatSettings(input: {
	systemPrompt?: unknown;
	temperature?: unknown;
}): ChatSettingsResult {
	// A tab opened before system prompts existed sends none, and expects the default.
	const { systemPrompt = DEFAULT_SYSTEM_PROMPT, temperature = null } = input;
	if (typeof systemPrompt !== 'string') return { ok: false, message: 'Invalid systemPrompt' };
	if (isTextTooLong(systemPrompt)) return { ok: false, message: TEXT_TOO_LONG };
	if (
		temperature !== null &&
		(typeof temperature !== 'number' || !isTemperatureValid(temperature))
	) {
		return { ok: false, message: TEMPERATURE_INVALID };
	}
	return { ok: true, settings: { systemPrompt: cleanText(systemPrompt), temperature } };
}
