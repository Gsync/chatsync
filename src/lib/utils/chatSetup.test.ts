import { describe, expect, it } from 'vitest';
import type { Prompt } from '$lib/types/database';
import { DEFAULT_SYSTEM_PROMPT } from './chatSettings';
import {
	canClear,
	clearingLosesText,
	clearSetup,
	composeMessage,
	continueSetup,
	describeSetup,
	findInvalidField,
	forgetPrompt,
	getFieldNames,
	isDefaultSetup,
	isEdited,
	isMarkedMissing,
	losesSystemPrompt,
	markMissing,
	NEW_SETUP,
	openChatSetup,
	pickingLosesText,
	pickPrompt,
	repeatSetup,
	setValue,
	startSetup,
	takeSavedPrompt,
	takeSentMessage,
	withMessage,
	type ChatSetup
} from './chatSetup';

const date = new Date(0);
const BOTH: Prompt = {
	id: 'both',
	projectId: 'p1',
	name: 'Reply to Ticket',
	systemPrompt: 'Support agent',
	userMessage: 'Review this',
	createdAt: date,
	updatedAt: date
};
const SYSTEM_ONLY: Prompt = { ...BOTH, id: 'system', userMessage: '' };
const MESSAGE_ONLY: Prompt = { ...BOTH, id: 'message', systemPrompt: '' };

function setup(changes: Partial<ChatSetup>): ChatSetup {
	return { ...NEW_SETUP, ...changes };
}

it.each([
	['typed text', { systemPrompt: 'Mine' }, true],
	['the default text', {}, false],
	['an empty field', { systemPrompt: ' \n' }, false],
	['text saved with a chat', { systemPrompt: 'Mine', savedSystemPrompt: 'Mine' }, false],
	['the same text as the next one', { systemPrompt: 'Next' }, false]
])('knows whether replacing %s loses it', (_, changes, expected) => {
	expect(losesSystemPrompt(setup(changes), 'Next')).toBe(expected);
});

it.each([
	['the default text', DEFAULT_SYSTEM_PROMPT, ''],
	['any other text', 'Mine', 'Custom'],
	['an empty field', '\n', 'No system prompt']
])('describes %s', (_, systemPrompt, expected) => {
	expect(describeSetup(setup({ systemPrompt }))).toBe(expected);
});

it.each([
	[{ temperature: 0.3 }, 'Temp 0.3'],
	[{ temperature: 0, systemPrompt: 'Mine' }, 'Custom · Temp 0']
])('describes a temperature', (changes, expected) => {
	expect(describeSetup(setup(changes))).toBe(expected);
});

it.each([
	[null, false, null],
	[0, false, null],
	[2, false, null],
	[-0.1, false, 'temperature'],
	[2.1, false, 'temperature'],
	[null, true, 'temperature']
])('checks a temperature of %s (unreadable: %s)', (temperature, unreadable, expected) => {
	const changes = { temperature, isTemperatureUnreadable: unreadable };
	expect(findInvalidField(setup(changes))).toBe(expected);
});

it('keeps the temperature when picking, and resets it when clearing', () => {
	const picked = pickPrompt(setup({ temperature: 0.3 }), BOTH);
	expect(picked.temperature).toBe(0.3);
	expect(clearSetup(picked).temperature).toBeNull();
});

it('can be cleared when only the temperature is set', () => {
	expect(isDefaultSetup(NEW_SETUP)).toBe(true);
	expect(isDefaultSetup(setup({ temperature: 0 }))).toBe(false);
	expect(isDefaultSetup(setup({ isTemperatureUnreadable: true }))).toBe(false);
});

it('finds a system prompt that is too long', () => {
	expect(findInvalidField(setup({ systemPrompt: 'a'.repeat(20_000) }))).toBeNull();
	expect(findInvalidField(setup({ systemPrompt: 'a'.repeat(20_001) }))).toBe('system-prompt');
});

describe('clearing', () => {
	it('brings back the default text and empties the message', () => {
		expect(clearSetup(setup({ systemPrompt: 'Mine', message: 'Hi' }))).toEqual(NEW_SETUP);
	});

	it('asks only when the user would lose text', () => {
		expect(clearingLosesText(setup({ systemPrompt: 'Mine' }))).toBe(true);
		expect(clearingLosesText(setup({ systemPrompt: '', message: 'Hi' }))).toBe(true);
		expect(clearingLosesText(setup({ systemPrompt: '' }))).toBe(false);
	});
});

describe('picking a prompt', () => {
	const picked = pickPrompt(NEW_SETUP, BOTH);

	it.each([
		['both texts', BOTH, 'Support agent', 'Review this'],
		['only a system prompt', SYSTEM_ONLY, 'Support agent', ''],
		['only a user message', MESSAGE_ONLY, '', 'Review this'],
		['nothing', null, DEFAULT_SYSTEM_PROMPT, '']
	])(
		'with %s fills in its texts and removes an untouched message',
		(_, prompt, system, message) => {
			expect(pickPrompt(picked, prompt)).toMatchObject({
				systemPrompt: system,
				message,
				selected: prompt
			});
		}
	);

	it("keeps the user's own message when the prompt has none", () => {
		const typed = { ...picked, message: 'My ticket' };
		expect(pickPrompt(typed, SYSTEM_ONLY).message).toBe('My ticket');
		expect(pickPrompt(typed, null).message).toBe('My ticket');
		expect(pickingLosesText(typed, SYSTEM_ONLY)).toBe(false);
	});

	it('asks only when typed or edited text would go', () => {
		expect(pickingLosesText(picked, MESSAGE_ONLY)).toBe(false);
		expect(pickingLosesText({ ...picked, systemPrompt: 'Edited' }, null)).toBe(true);
		expect(pickingLosesText({ ...picked, message: 'Edited' }, MESSAGE_ONLY)).toBe(true);
	});

	it('is described by its name, and marked once its system prompt changes', () => {
		expect(describeSetup(picked)).toBe('Reply to Ticket');
		expect(isEdited(picked)).toBe(false);
		expect(isEdited({ ...picked, message: 'Edited' })).toBe(false);
		expect(isEdited({ ...picked, systemPrompt: 'Edited' })).toBe(true);
	});

	it('is cleared with its whole message', () => {
		expect(clearingLosesText(picked)).toBe(false);
		expect(clearingLosesText({ ...picked, message: 'Edited' })).toBe(true);
		expect(clearSetup({ ...picked, message: 'Edited' })).toEqual(NEW_SETUP);
	});
});

describe('a new chat', () => {
	const sent = takeSentMessage(pickPrompt(NEW_SETUP, BOTH));
	const edited = { ...BOTH, systemPrompt: 'Better' };
	const options = { hasStarted: true, keepsEdits: true };

	it('takes a system prompt edited on the Prompts page, but not the message', () => {
		const started = takeSavedPrompt(sent, edited, options);
		expect(started.systemPrompt).toBe('Support agent');
		expect(continueSetup(started)).toMatchObject({ systemPrompt: 'Better', message: '' });
	});

	it("keeps the user's own system prompt", () => {
		const started = takeSavedPrompt({ ...sent, systemPrompt: 'Mine' }, edited, options);
		expect(continueSetup(started).systemPrompt).toBe('Mine');
		expect(isEdited(continueSetup(started))).toBe(true);
	});

	it('takes the text just saved from a chat that has started', () => {
		const started = { ...sent, systemPrompt: 'Mine' };
		const saved = takeSavedPrompt(started, edited, { hasStarted: true, keepsEdits: false });
		expect(saved.systemPrompt).toBe('Mine');
		expect(isEdited(saved)).toBe(false);
		expect(continueSetup(saved).systemPrompt).toBe('Better');
	});
});

describe('saving in a chat that has not started', () => {
	const inPlayground = { hasStarted: false, keepsEdits: false };
	const onPromptsPage = { hasStarted: false, keepsEdits: true };
	const changed = { ...BOTH, systemPrompt: 'Better', userMessage: 'Check this' };

	it('takes both saved texts when the message is untouched', () => {
		const picked = pickPrompt(NEW_SETUP, BOTH);
		for (const options of [inPlayground, onPromptsPage]) {
			const next = takeSavedPrompt(picked, changed, options);
			expect(next).toMatchObject({ systemPrompt: 'Better', message: 'Check this' });
			expect(pickingLosesText(next, MESSAGE_ONLY)).toBe(false);
		}
	});

	it('keeps test data in the message box', () => {
		const typed = { ...pickPrompt(NEW_SETUP, BOTH), message: 'Review this: my ticket' };
		expect(takeSavedPrompt(typed, changed, inPlayground).message).toBe('Review this: my ticket');
	});

	it('keeps a changed system prompt after an edit on the Prompts page', () => {
		const typed = { ...pickPrompt(NEW_SETUP, BOTH), systemPrompt: 'Mine' };
		const next = takeSavedPrompt(typed, changed, onPromptsPage);
		expect(next.systemPrompt).toBe('Mine');
		expect(isEdited(next)).toBe(true);
	});

	it('counts a typed message as untouched once it is saved', () => {
		const typed = setup({ systemPrompt: 'Support agent', message: 'Review this' });
		const next = takeSavedPrompt(typed, BOTH, inPlayground);
		expect(pickPrompt(next, SYSTEM_ONLY).message).toBe('');
	});
});

it("makes the text the user's own when the selected prompt is deleted", () => {
	const picked = pickPrompt(NEW_SETUP, BOTH);
	const kept = forgetPrompt(picked, BOTH.id);
	expect(kept).toMatchObject({
		systemPrompt: 'Support agent',
		message: 'Review this',
		selected: null
	});
	expect(pickingLosesText(kept, null)).toBe(true);
	expect(forgetPrompt(picked, 'other')).toBe(picked);
});

it('opening a chat deselects the prompt and removes only an untouched message', () => {
	const picked = pickPrompt(NEW_SETUP, BOTH);
	const saved = { systemPrompt: 'Saved', temperature: 0.3 };
	expect(openChatSetup(picked, saved)).toMatchObject({
		systemPrompt: 'Saved',
		temperature: 0.3,
		message: '',
		selected: null
	});
	expect(openChatSetup({ ...picked, message: 'Mine' }, saved).message).toBe('Mine');
});

describe('variables', () => {
	const settings = { systemPrompt: 'Saved', temperature: null };
	const draft = setup({ message: 'Hi {{a}}', values: { a: 'Ana' } });
	const plain = { ...draft, isPlainText: true };

	it('trims the template, but not a value at its end', () => {
		const message = composeMessage(
			setup({ message: ' Hi {{a}}\n', values: { a: 'Ana ', old: 'x' } })
		);
		expect(message).toEqual({
			text: 'Hi Ana ',
			filled: { template: 'Hi {{a}}', values: { a: 'Ana ' } }
		});
	});

	it('sends ordinary and plain text without a template', () => {
		expect(composeMessage(setup({ message: ' Hi ' }))).toEqual({ text: 'Hi' });
		expect(composeMessage(plain)).toEqual({ text: 'Hi {{a}}' });
		expect(getFieldNames(plain)).toEqual([]);
	});

	it('brings a value back with its variable', () => {
		const renamed = withMessage(draft, 'Hi {{b}}');
		expect(composeMessage(renamed).filled?.values).toEqual({ b: '' });
		expect(composeMessage(withMessage(renamed, 'Hi {{a}}')).text).toBe('Hi Ana');
	});

	it('marks a missing value until it is entered', () => {
		const marked = markMissing(setup({ message: '{{a}} {{b}}', values: { a: 'x', b: ' ' } }));
		expect(marked.missing).toEqual(['b']);
		expect(isMarkedMissing(marked, 'a')).toBe(false);
		expect(isMarkedMissing(marked, 'b')).toBe(true);
		expect(isMarkedMissing(setValue(marked, 'b', 'y'), 'b')).toBe(false);
		expect(markMissing({ ...plain, values: {} }).missing).toEqual([]);
	});

	it.each([
		['picking a prompt', pickPrompt(draft, BOTH)],
		['a new chat', startSetup(draft)],
		['opening a chat', openChatSetup(draft, settings)]
	])('keeps the values after %s', (_, next) => {
		expect(next.values).toEqual({ a: 'Ana' });
	});

	it.each([
		['sending', takeSentMessage(plain)],
		['clearing', clearSetup(plain)]
	])('removes the values and plain text after %s', (_, next) => {
		expect(next).toMatchObject({ message: '', values: {}, isPlainText: false });
	});

	it.each([
		['the message has no variable', withMessage(plain, 'Hi'), false],
		['a prompt is picked', pickPrompt(plain, SYSTEM_ONLY), false],
		['the message is edited', withMessage(plain, 'Hello {{a}}'), true],
		['a new chat keeps the message', startSetup(plain), true],
		['another chat keeps the message', openChatSetup(plain, settings), true]
	])('knows whether plain text stays on when %s', (_, next, expected) => {
		expect(next.isPlainText).toBe(expected);
	});

	it('can be cleared, and asks only when a value was entered', () => {
		expect(canClear(NEW_SETUP)).toBe(false);
		const picked = pickPrompt(NEW_SETUP, { ...MESSAGE_ONLY, userMessage: 'Hi {{a}}' });
		expect(canClear(setup({ message: 'Hi {{a}}' }))).toBe(true);
		expect(clearingLosesText(setValue(picked, 'a', ' '))).toBe(false);
		expect(clearingLosesText(setValue(picked, 'a', 'Ana'))).toBe(true);
	});
});

describe('repeating a message', () => {
	const filled = { template: 'Hi {{a}}', values: { a: 'Ana' } };
	const started = { ...takeSentMessage(pickPrompt(NEW_SETUP, BOTH)), temperature: 0.3 };

	it('brings back the template and values, and keeps hidden values and the rest of the setup', () => {
		const draft = { ...started, message: '{{b}}', values: { a: 'Old', b: 'x' }, isPlainText: true };
		expect(repeatSetup(draft, filled)).toMatchObject({
			message: 'Hi {{a}}',
			values: { a: 'Ana', b: 'x' },
			isPlainText: false,
			systemPrompt: 'Support agent',
			temperature: 0.3,
			selected: BOTH
		});
	});

	it("keeps the chat's system prompt when the saved prompt has changed since", () => {
		const edited = { ...BOTH, systemPrompt: 'Better' };
		const saved = takeSavedPrompt(started, edited, { hasStarted: true, keepsEdits: true });
		const next = repeatSetup(saved, filled);
		expect(next.systemPrompt).toBe('Support agent');
		expect(isEdited(next)).toBe(true);
	});
});
