import { describe, expect, it } from 'vitest';
import { DEFAULT_SYSTEM_PROMPT } from './chatSettings';
import {
	clearingLosesText,
	clearSetup,
	describeSetup,
	findInvalidField,
	losesSystemPrompt,
	NEW_SETUP,
	type ChatSetup
} from './chatSetup';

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
