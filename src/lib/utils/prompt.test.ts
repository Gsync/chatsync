import { expect, it } from 'vitest';
import { parsePrompt } from './prompt';

const LONG = 'a'.repeat(20_001);

it.each([
	['only a system prompt', { systemPrompt: ' Be brief.\n', userMessage: ' \n' }],
	['only a user message', { systemPrompt: '', userMessage: 'Summarize:\n' }]
])('accepts %s, keeping its text as typed', (_, texts) => {
	expect(parsePrompt({ name: '  Tutor ', ...texts })).toEqual({
		ok: true,
		values: {
			name: 'Tutor',
			systemPrompt: texts.systemPrompt,
			userMessage: texts.userMessage.trim() ? texts.userMessage : ''
		}
	});
});

it.each([
	['a blank name', { name: ' ', userMessage: 'Hi' }, 'Enter a prompt name.', null],
	['a long name', { name: 'a'.repeat(61), userMessage: 'Hi' }, 'Use 60 characters or fewer.', null],
	['no texts', { name: 'A' }, null, 'Add a system prompt or a user message.'],
	['a long text', { name: 'A', userMessage: LONG }, null, 'Use 20,000 characters or fewer.'],
	['nothing', {}, 'Enter a prompt name.', 'Add a system prompt or a user message.']
])('refuses %s', (_, input, name, text) => {
	expect(parsePrompt(input)).toEqual({ ok: false, errors: { name, text } });
});
