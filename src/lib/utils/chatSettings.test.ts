import { expect, it } from 'vitest';
import { DEFAULT_SYSTEM_PROMPT, parseChatSettings, TEXT_TOO_LONG } from './chatSettings';

it.each([
	['a missing prompt as the default', undefined, DEFAULT_SYSTEM_PROMPT],
	['an empty prompt as none', '', ''],
	['only spaces and blank lines as none', ' \n\t ', ''],
	['any other text exactly as typed', '  Be brief.\n', '  Be brief.\n'],
	['20,000 characters', 'a'.repeat(20_000), 'a'.repeat(20_000)]
])('accepts %s', (_, systemPrompt, expected) => {
	expect(parseChatSettings({ systemPrompt })).toEqual({
		ok: true,
		settings: { systemPrompt: expected }
	});
});

it.each([
	['20,001 characters', 'a'.repeat(20_001), TEXT_TOO_LONG],
	['a value that is not text', null, 'Invalid systemPrompt']
])('refuses %s', (_, systemPrompt, message) => {
	expect(parseChatSettings({ systemPrompt })).toEqual({ ok: false, message });
});
