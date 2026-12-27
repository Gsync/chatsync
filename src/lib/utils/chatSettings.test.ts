import { expect, it } from 'vitest';
import {
	DEFAULT_SYSTEM_PROMPT,
	parseChatSettings,
	TEMPERATURE_INVALID,
	TEXT_TOO_LONG
} from './chatSettings';

it.each([
	['a missing prompt as the default', undefined, DEFAULT_SYSTEM_PROMPT],
	['an empty prompt as none', '', ''],
	['only spaces and blank lines as none', ' \n\t ', ''],
	['any other text exactly as typed', '  Be brief.\n', '  Be brief.\n'],
	['20,000 characters', 'a'.repeat(20_000), 'a'.repeat(20_000)]
])('accepts %s', (_, systemPrompt, expected) => {
	expect(parseChatSettings({ systemPrompt })).toEqual({
		ok: true,
		settings: { systemPrompt: expected, temperature: null }
	});
});

it.each([
	['20,001 characters', 'a'.repeat(20_001), TEXT_TOO_LONG],
	['a value that is not text', null, 'Invalid systemPrompt']
])('refuses %s', (_, systemPrompt, message) => {
	expect(parseChatSettings({ systemPrompt })).toEqual({ ok: false, message });
});

it.each([undefined, null, 0, 0.35, 2])('accepts a temperature of %s', (temperature) => {
	expect(parseChatSettings({ temperature })).toMatchObject({
		settings: { temperature: temperature ?? null }
	});
});

it.each([-0.1, 2.1, NaN, '1', {}])('refuses a temperature of %s', (temperature) => {
	expect(parseChatSettings({ temperature })).toEqual({ ok: false, message: TEMPERATURE_INVALID });
});
