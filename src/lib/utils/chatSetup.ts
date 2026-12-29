import type { Prompt } from '$lib/types/database';
import {
	cleanText,
	DEFAULT_SYSTEM_PROMPT,
	isTemperatureValid,
	isTextTooLong,
	type ChatSettings
} from './chatSettings';
import {
	selectPrompt,
	type OpenedScenario,
	type OpenedTestCase,
	type Scenario,
	type ScenarioSource
} from './scenario';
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
	// The variables that had no value when the user last tried to send, or when a prompt or test case
	// was filled in.
	missing: string[];
	// The test case the setup was filled in from, while the line above the message box names it.
	source: ScenarioSource | null;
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
	missing: [],
	source: null
};

export type SetupField = 'system-prompt' | 'temperature';

function isSystemPromptUntouched({ systemPrompt, filled }: ChatSetup): boolean {
	return cleanText(systemPrompt) === filled.systemPrompt;
}

function isMessageUntouched({ message, filled, source }: ChatSetup): boolean {
	const templates = source?.filledIn.map(({ template }) => template) ?? [];
	return [filled.userMessage, ...templates].includes(cleanText(message));
}

function isValueUntouched({ source }: ChatSetup, name: string, value: string): boolean {
	return source?.filledIn.some(({ values }) => getValue(values, name) === value) ?? false;
}

export function losesSystemPrompt(setup: ChatSetup, next: string): boolean {
	const current = cleanText(setup.systemPrompt);
	if (!current || isSystemPromptUntouched(setup)) return false;
	const { savedSystemPrompt, source } = setup;
	const known = [DEFAULT_SYSTEM_PROMPT, savedSystemPrompt, source?.scenario.systemPrompt, next];
	return !known.includes(current);
}

function losesMessage(setup: ChatSetup, next: string): boolean {
	const current = cleanText(setup.message);
	return current !== '' && current !== next && !isMessageUntouched(setup);
}

// Sending removes the spaces around a message, so a prompt that differs only in those replaces nothing.
function replacesMessage({ message }: ChatSetup, next: string): boolean {
	return message.trim() !== '' && message.trim() !== next.trim();
}

// Hidden values count too.
function losesValue(setup: ChatSetup, next: VariableValues): boolean {
	return Object.entries(setup.values).some(
		([name, value]) =>
			value.trim() !== '' && getValue(next, name) !== value && !isValueUntouched(setup, name, value)
	);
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

// Values without a field, which can be copied into an empty one.
export function getUnusedNames(setup: ChatSetup): string[] {
	const shown = getFieldNames(setup);
	return Object.keys(setup.values).filter(
		(name) => !shown.includes(name) && getValue(setup.values, name).trim() !== ''
	);
}

export function copyValue(setup: ChatSetup, { from, to }: { from: string; to: string }): ChatSetup {
	return setValue(setup, to, getValue(setup.values, from));
}

export function getChangedValues(setup: ChatSetup): Record<string, { text: string }> {
	const testCase = setup.source?.testCase;
	if (!testCase) return {};
	const changed = getFieldNames(setup)
		.map((name) => ({ name, text: getValue(setup.values, name) }))
		.filter(({ name, text }) => text.trim() !== '' && text !== getValue(testCase.values, name));
	return Object.fromEntries(changed.map(({ name, text }) => [name, { text }]));
}

// The user can have opened something else before the save finished. The saved values replace the
// older ones, which then count as the user's own. After a send, filledIn is empty and stays so.
export function takeSavedValues(setup: ChatSetup, testCase: OpenedTestCase): ChatSetup {
	const { source } = setup;
	if (source?.testCase?.id !== testCase.id) return setup;
	const update = <T extends FilledTemplate>(filled: T): T => ({
		...filled,
		values: { ...filled.values, ...testCase.values }
	});
	const { scenario, filledIn } = source;
	return {
		...setup,
		source: { ...source, testCase, scenario: update(scenario), filledIn: filledIn.map(update) }
	};
}

// The template is trimmed, not the final text, so a value at the end keeps its spacing.
export function composeMessage(setup: ChatSetup): OutgoingMessage {
	const template = setup.message.trim();
	if (getFieldNames(setup).length === 0) return { text: template };
	const filled = keepUsedValues({ template, values: setup.values });
	return { text: fillVariables(filled), filled };
}

// A prompt without a user message leaves the user's own message alone. A test case's message is
// asked about even when it is untouched.
export function pickingLosesText(setup: ChatSetup, prompt: Prompt | null): boolean {
	const { systemPrompt, userMessage } = prompt ?? NOTHING_FILLED;
	if (losesSystemPrompt(setup, systemPrompt)) return true;
	if (userMessage === '') return false;
	return setup.source ? replacesMessage(setup, userMessage) : losesMessage(setup, userMessage);
}

export function pickPrompt(setup: ChatSetup, prompt: Prompt | null): ChatSetup {
	const { systemPrompt, userMessage } = prompt ?? NOTHING_FILLED;
	const { source, filled } = setup;
	// A test case's message stays unless the prompt has its own.
	const keepsMessage = userMessage === '' && (source !== null || !isMessageUntouched(setup));
	const next: ChatSetup = {
		...setup,
		systemPrompt,
		message: keepsMessage ? setup.message : userMessage,
		selected: prompt,
		filled: {
			systemPrompt,
			userMessage: source && keepsMessage ? filled.userMessage : userMessage
		},
		isPlainText: keepsMessage && setup.isPlainText,
		missing: [],
		source: source && { ...source, promptNote: null }
	};
	return source ? markMissing(next) : next;
}

export function openScenarioSetup(opened: OpenedScenario): ChatSetup {
	const { scenario, label, testCase, reference } = opened;
	const { systemPrompt, template, isPlainText, values, temperature } = scenario;
	const { selected, note } = selectPrompt(opened);
	const next: ChatSetup = {
		...NEW_SETUP,
		systemPrompt,
		isPlainText,
		temperature,
		selected,
		filled: { systemPrompt, userMessage: template },
		values,
		source: {
			scenario,
			label,
			promptNote: note,
			hasChosenModel: false,
			hasSent: false,
			filledIn: [{ template, values }],
			testCase,
			reference
		}
	};
	return markMissing(withMessage(next, template));
}

export function openingLosesText(setup: ChatSetup, next: Scenario): boolean {
	return (
		losesSystemPrompt(setup, next.systemPrompt) ||
		losesMessage(setup, next.template) ||
		losesValue(setup, next.values)
	);
}

// Removes what a test case filled in, unless the user changed it.
function leaveSource(setup: ChatSetup): ChatSetup {
	if (!setup.source) return setup;
	const values = Object.entries(setup.values).filter(
		([name, value]) => !isValueUntouched(setup, name, value)
	);
	return {
		...setup,
		message: isMessageUntouched(setup) ? '' : setup.message,
		values: Object.fromEntries(values),
		source: null
	};
}

export function clearSetup(setup: ChatSetup): ChatSetup {
	return { ...startSetup(setup), message: '', values: {}, isPlainText: false };
}

export function clearingLosesText(setup: ChatSetup): boolean {
	return (
		losesMessage(setup, '') ||
		losesSystemPrompt(setup, DEFAULT_SYSTEM_PROMPT) ||
		losesValue(setup, {})
	);
}

export function canClear(setup: ChatSetup): boolean {
	return !isDefaultSetup(setup) || findVariables(setup.message).length > 0 || setup.source !== null;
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
		missing: [],
		source: setup.source && { ...setup.source, hasSent: true, filledIn: [] }
	};
}

// Back to the defaults, except a message the user typed and any values.
export function startSetup(setup: ChatSetup): ChatSetup {
	const kept = leaveSource(setup);
	const next = pickPrompt(kept, null);
	return {
		...withMessage({ ...next, isPlainText: kept.isPlainText }, next.message),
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

// isSaved: the message was saved with its chat, so replacing it later loses nothing.
export type RepeatedMessage = FilledTemplate & { isPlainText?: boolean; isSaved?: boolean };

// For "Try other values", and for the panel's "New chat" after a test case. Keeps the setup's
// system prompt, which is marked as edited if the selected prompt has changed since.
export function repeatSetup(setup: ChatSetup, repeated: RepeatedMessage): ChatSetup {
	const { template, values, isPlainText = false, isSaved = false } = repeated;
	const { systemPrompt } = setup.selected ?? setup.filled;
	const { source } = setup;
	const saved = isSaved ? [{ template, values }] : [];
	return {
		...setup,
		message: template,
		values: { ...setup.values, ...values },
		isPlainText: isPlainText && findVariables(template).length > 0,
		missing: [],
		filled: { systemPrompt, userMessage: '' },
		source: source && { ...source, filledIn: [source.scenario, ...saved] }
	};
}

export function openChatSetup(
	setup: ChatSetup,
	{ systemPrompt, temperature }: ChatSettings
): ChatSetup {
	const kept = leaveSource(setup);
	const next: ChatSetup = {
		...NEW_SETUP,
		systemPrompt,
		temperature,
		savedSystemPrompt: systemPrompt,
		filled: { systemPrompt, userMessage: '' },
		values: kept.values,
		isPlainText: kept.isPlainText
	};
	return withMessage(next, isMessageUntouched(kept) ? '' : kept.message);
}

// For the selected prompt after a save. On the Prompts page the user didn't see the Playground's
// text, so a system prompt they changed there is kept.
export function takeSavedPrompt(
	setup: ChatSetup,
	prompt: Prompt,
	{ hasStarted, keepsEdits }: { hasStarted: boolean; keepsEdits: boolean }
): ChatSetup {
	const takesSystemPrompt = !keepsEdits || isSystemPromptUntouched(setup);
	const source = setup.source && { ...setup.source, promptNote: null };
	// A chat that has started keeps its text. Counting it as untouched lets New chat load the new one.
	const systemPrompt = hasStarted ? cleanText(setup.systemPrompt) : prompt.systemPrompt;
	const next: ChatSetup = takesSystemPrompt
		? {
				...setup,
				systemPrompt,
				selected: prompt,
				filled: { ...setup.filled, systemPrompt },
				source
			}
		: { ...setup, selected: prompt, source };

	const message = cleanText(setup.message);
	// Not isMessageUntouched(): a message brought back by New chat can be the user's own edit.
	const isFilledIn = [setup.filled.userMessage, source?.scenario.template].includes(message);
	const takesMessage =
		!hasStarted && message !== '' && isFilledIn && (!source || prompt.userMessage !== '');
	const isMessageSaved = !keepsEdits && message === prompt.userMessage;
	if (!takesMessage && !isMessageSaved) return next;
	// A new template turns variables on. The user's own text keeps its mode.
	const isPlainText = next.isPlainText && message === prompt.userMessage;
	return {
		...withMessage({ ...next, isPlainText }, prompt.userMessage),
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
