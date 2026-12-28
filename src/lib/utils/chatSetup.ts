import type { Prompt } from '$lib/types/database';
import {
	cleanText,
	DEFAULT_SYSTEM_PROMPT,
	isTemperatureValid,
	isTextTooLong,
	type ChatSettings
} from './chatSettings';
import {
	fillVariables,
	findMissingValues,
	findVariables,
	getValue,
	keepUsedValues,
	type FilledTemplate,
	type VariableValues
} from './variables';

type Texts = Pick<Prompt, 'systemPrompt' | 'userMessage'>;

export type ChatSetup = {
	systemPrompt: string;
	message: string;
	temperature: number | null;
	// The field holds something that isn't a number, such as "1e".
	isTemperatureUnreadable: boolean;
	// The one last saved with a chat, so replacing it loses nothing.
	savedSystemPrompt: string | null;
	selected: Prompt | null;
	// The texts last filled in from a saved prompt, or saved to one. Text that still matches is
	// untouched.
	filled: Texts;
	// By name. A value stays when its variable leaves the message, so it is there if it comes back.
	values: VariableValues;
	// "Send as plain text" is on for this message.
	isPlainText: boolean;
	// The variables that had no value when the user last tried to send.
	missing: string[];
};

export type OutgoingMessage = { text: string; filled?: FilledTemplate };

const NOTHING_FILLED: Texts = { systemPrompt: DEFAULT_SYSTEM_PROMPT, userMessage: '' };

export const NEW_SETUP: ChatSetup = {
	systemPrompt: DEFAULT_SYSTEM_PROMPT,
	message: '',
	temperature: null,
	isTemperatureUnreadable: false,
	savedSystemPrompt: null,
	selected: null,
	filled: NOTHING_FILLED,
	values: {},
	isPlainText: false,
	missing: []
};

export type SetupField = 'system-prompt' | 'temperature';

function isSystemPromptUntouched({ systemPrompt, filled }: ChatSetup): boolean {
	return cleanText(systemPrompt) === filled.systemPrompt;
}

function isMessageUntouched({ message, filled }: ChatSetup): boolean {
	return cleanText(message) === filled.userMessage;
}

export function losesSystemPrompt(setup: ChatSetup, next: string): boolean {
	const current = cleanText(setup.systemPrompt);
	if (!current || isSystemPromptUntouched(setup)) return false;
	return ![DEFAULT_SYSTEM_PROMPT, setup.savedSystemPrompt, next].includes(current);
}

function losesMessage(setup: ChatSetup, next: string): boolean {
	const current = cleanText(setup.message);
	return current !== '' && current !== next && !isMessageUntouched(setup);
}

// Variables turn back on once the message has none.
export function withMessage(setup: ChatSetup, message: string): ChatSetup {
	const isPlainText = setup.isPlainText && findVariables(message).length > 0;
	return { ...setup, message, isPlainText };
}

export function getFieldNames({ message, isPlainText }: ChatSetup): string[] {
	return isPlainText ? [] : findVariables(message);
}

export function setValue(setup: ChatSetup, name: string, value: string): ChatSetup {
	return { ...setup, values: { ...setup.values, [name]: value } };
}

export function isMarkedMissing({ missing, values }: ChatSetup, name: string): boolean {
	return missing.includes(name) && !getValue(values, name).trim();
}

export function markMissing(setup: ChatSetup): ChatSetup {
	if (setup.isPlainText) return { ...setup, missing: [] };
	const { message: template, values } = setup;
	return { ...setup, missing: findMissingValues({ template, values }) };
}

// The template is trimmed, not the final text, so a value at the end keeps its spacing.
export function composeMessage(setup: ChatSetup): OutgoingMessage {
	const template = setup.message.trim();
	if (getFieldNames(setup).length === 0) return { text: template };
	const filled = keepUsedValues({ template, values: setup.values });
	return { text: fillVariables(filled), filled };
}

// A prompt without a user message leaves the user's own message alone.
export function pickingLosesText(setup: ChatSetup, prompt: Prompt | null): boolean {
	const { systemPrompt, userMessage } = prompt ?? NOTHING_FILLED;
	return (
		losesSystemPrompt(setup, systemPrompt) ||
		(userMessage !== '' && losesMessage(setup, userMessage))
	);
}

export function pickPrompt(setup: ChatSetup, prompt: Prompt | null): ChatSetup {
	const { systemPrompt, userMessage } = prompt ?? NOTHING_FILLED;
	const replacesMessage = userMessage !== '' || isMessageUntouched(setup);
	return {
		...setup,
		systemPrompt,
		message: replacesMessage ? userMessage : setup.message,
		selected: prompt,
		filled: { systemPrompt, userMessage },
		isPlainText: false,
		missing: []
	};
}

export function clearSetup(setup: ChatSetup): ChatSetup {
	return { ...startSetup(setup), message: '', values: {}, isPlainText: false };
}

export function clearingLosesText(setup: ChatSetup): boolean {
	return (
		losesMessage(setup, '') ||
		losesSystemPrompt(setup, DEFAULT_SYSTEM_PROMPT) ||
		Object.values(setup.values).some((value) => value.trim() !== '')
	);
}

export function canClear(setup: ChatSetup): boolean {
	return !isDefaultSetup(setup) || findVariables(setup.message).length > 0;
}

export function isDefaultSetup(setup: ChatSetup): boolean {
	return describeSetup(setup) === '' && !setup.isTemperatureUnreadable;
}

export function isEdited(setup: ChatSetup): boolean {
	return setup.selected !== null && !isSystemPromptUntouched(setup);
}

// Empty when nothing is set, so the header button has no mark.
export function describeSetup(setup: ChatSetup): string {
	const { temperature } = setup;
	const parts = [describePrompt(setup), temperature === null ? '' : `Temp ${temperature}`];
	return parts.filter(Boolean).join(' · ');
}

function describePrompt(setup: ChatSetup): string {
	if (setup.selected) return setup.selected.name;
	const systemPrompt = cleanText(setup.systemPrompt);
	if (systemPrompt === DEFAULT_SYSTEM_PROMPT) return '';
	return systemPrompt ? 'Custom' : 'No system prompt';
}

export function takeSentMessage(setup: ChatSetup): ChatSetup {
	return {
		...setup,
		message: '',
		filled: { ...setup.filled, userMessage: '' },
		values: {},
		isPlainText: false,
		missing: []
	};
}

// Back to the defaults, except a message the user typed and any values.
export function startSetup(setup: ChatSetup): ChatSetup {
	const next = pickPrompt(setup, null);
	return {
		...withMessage({ ...next, isPlainText: setup.isPlainText }, next.message),
		temperature: null,
		isTemperatureUnreadable: false
	};
}

// Takes the latest saved system prompt, unless the user has changed theirs.
export function continueSetup(setup: ChatSetup): ChatSetup {
	if (!setup.selected || !isSystemPromptUntouched(setup)) return setup;
	const { systemPrompt } = setup.selected;
	return { ...setup, systemPrompt, filled: { ...setup.filled, systemPrompt } };
}

// A hidden value counts too, if the repeated message has a different one under the same name.
export function repeatingLosesText(setup: ChatSetup, { values }: FilledTemplate): boolean {
	if (setup.message.trim()) return true;
	return Object.entries(values).some(([name, value]) => {
		const current = getValue(setup.values, name);
		return current.trim() !== '' && current !== value;
	});
}

// For "Try other values". Keeps the chat's own system prompt, which is marked as edited if the
// selected prompt has changed since.
export function repeatSetup(setup: ChatSetup, { template, values }: FilledTemplate): ChatSetup {
	const { systemPrompt } = setup.selected ?? setup.filled;
	return {
		...setup,
		message: template,
		values: { ...setup.values, ...values },
		isPlainText: false,
		missing: [],
		filled: { systemPrompt, userMessage: '' }
	};
}

export function openChatSetup(
	setup: ChatSetup,
	{ systemPrompt, temperature }: ChatSettings
): ChatSetup {
	const next: ChatSetup = {
		...NEW_SETUP,
		systemPrompt,
		temperature,
		savedSystemPrompt: systemPrompt,
		filled: { systemPrompt, userMessage: '' },
		values: setup.values,
		isPlainText: setup.isPlainText
	};
	return withMessage(next, isMessageUntouched(setup) ? '' : setup.message);
}

// For the selected prompt after a save. On the Prompts page the user didn't see the Playground's
// text, so a system prompt they changed there is kept.
export function takeSavedPrompt(
	setup: ChatSetup,
	prompt: Prompt,
	{ hasStarted, keepsEdits }: { hasStarted: boolean; keepsEdits: boolean }
): ChatSetup {
	const takesSystemPrompt = !keepsEdits || isSystemPromptUntouched(setup);
	// A chat that has started keeps its text. Counting it as untouched lets New chat load the new one.
	const systemPrompt = hasStarted ? cleanText(setup.systemPrompt) : prompt.systemPrompt;
	const next: ChatSetup = takesSystemPrompt
		? { ...setup, systemPrompt, selected: prompt, filled: { ...setup.filled, systemPrompt } }
		: { ...setup, selected: prompt };

	const message = cleanText(setup.message);
	const takesMessage = !hasStarted && message !== '' && isMessageUntouched(setup);
	const isMessageSaved = !keepsEdits && message === prompt.userMessage;
	if (!takesMessage && !isMessageSaved) return next;
	return {
		...withMessage(next, prompt.userMessage),
		filled: { ...next.filled, userMessage: prompt.userMessage }
	};
}

// The text stays, and counts as the user's own.
export function forgetPrompt(setup: ChatSetup, id: string): ChatSetup {
	if (setup.selected?.id !== id) return setup;
	return { ...setup, selected: null, filled: NOTHING_FILLED };
}

export function findInvalidField(setup: ChatSetup): SetupField | null {
	if (isTextTooLong(setup.systemPrompt)) return 'system-prompt';
	const { temperature, isTemperatureUnreadable } = setup;
	const isInvalid = temperature !== null && !isTemperatureValid(temperature);
	return isInvalid || isTemperatureUnreadable ? 'temperature' : null;
}
