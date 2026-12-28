import { describe, expect, it } from 'vitest';
import {
	describeValues,
	fillVariables,
	findMissingValues,
	findVariables,
	keepUsedValues,
	parseUserMessage,
	splitAtVariables
} from './variables';

describe('findVariables', () => {
	it.each([
		['once each, in order', '{{b}} {{a}} {{b}}', ['b', 'a']],
		['with spaces inside the braces', '{{ name }} {{name}}', ['name']],
		['by exact case', '{{Name}} {{name}}', ['Name', 'name']],
		['with digits and underscores', '{{ticket_2}}', ['ticket_2']],
		[
			'with accents, stored either way',
			'{{société}} {{socie\u0301te\u0301}}',
			['société', 'socie\u0301te\u0301']
		]
	])('finds names %s', (_, template, expected) => {
		expect(findVariables(template)).toEqual(expected);
	});

	it.each([
		'{{ user.name }}',
		'{{#if x}}',
		'{{product name}}',
		'{{ticket-text}}',
		'{{}}',
		'{name}',
		'{{1st}}',
		'{{_name}}',
		'{{name\n}}'
	])('leaves %j as text', (template) => {
		expect(findVariables(template)).toEqual([]);
	});
});

describe('fillVariables', () => {
	it('fills every place with the exact value', () => {
		const values = { a: ' line 1\nline 2 ' };
		expect(fillVariables({ template: '{{a}}|{{ a }}', values })).toBe(
			' line 1\nline 2 | line 1\nline 2 '
		);
	});

	it.each(['{{b}}', '$& $1 $$'])('gives %j in a value no special meaning', (a) => {
		expect(fillVariables({ template: '{{a}} {{b}}', values: { a, b: 'B' } })).toBe(`${a} B`);
	});

	it.each(['constructor', 'toString'])('treats %s like any other name', (name) => {
		const template = `{{${name}}}`;
		expect(findMissingValues({ template, values: {} })).toEqual([name]);
		expect(fillVariables({ template, values: { [name]: 'x' } })).toBe('x');
	});
});

it('counts empty and blank values as missing, in order', () => {
	const values = { a: 'x', b: ' \n', d: '' };
	expect(findMissingValues({ template: '{{d}} {{c}} {{b}} {{a}}', values })).toEqual([
		'd',
		'c',
		'b'
	]);
});

it('keeps only the values the template uses', () => {
	const values = { a: '1', old: '2' };
	expect(keepUsedValues({ template: '{{a}}', values })).toEqual({
		template: '{{a}}',
		values: { a: '1' }
	});
});

it('describes the values on one line, in template order', () => {
	const values = { ticket: ' Help\n', productName: 'Acme\n\n  CRM' };
	expect(describeValues({ template: '{{productName}} {{ticket}}', values })).toBe(
		'Acme CRM · Help'
	);
});

it('splits a template without changing its text', () => {
	const parts = splitAtVariables('Hi {{ a }}!');
	expect(parts).toEqual([
		{ text: 'Hi ', isVariable: false },
		{ text: '{{ a }}', isVariable: true },
		{ text: '!', isVariable: false }
	]);
});

describe('parseUserMessage', () => {
	it('keeps ordinary text as it is', () => {
		expect(parseUserMessage({ content: 'Hi {{a}}' })).toEqual({ ok: true, content: 'Hi {{a}}' });
	});

	it('fills in a template and drops extra values', () => {
		const body = { template: 'Hi {{a}}', values: { a: 'Ana', extra: 1 } };
		expect(parseUserMessage(body)).toEqual({
			ok: true,
			content: 'Hi Ana',
			filled: { template: 'Hi {{a}}', values: { a: 'Ana' } }
		});
	});

	it.each([
		['nothing', {}, 'Missing or invalid content'],
		[
			'both forms',
			{ content: 'x', template: '{{a}}', values: { a: 'x' } },
			'Send either content or a template with values'
		],
		['no values', { template: '{{a}}' }, 'Missing or invalid template or values'],
		['no template', { values: { a: 'x' } }, 'Missing or invalid template or values'],
		['no variables', { template: 'Hi', values: {} }, 'The template has no variables'],
		['a missing value', { template: '{{a}}', values: {} }, 'Missing value for a'],
		['a blank value', { template: '{{a}}', values: { a: ' ' } }, 'Missing value for a'],
		['a number', { template: '{{a}}', values: { a: 1 } }, 'Values must be text'],
		['null', { template: '{{a}}', values: { a: null } }, 'Values must be text'],
		[
			'a small request that fills in to a huge text',
			{ template: '{{a}}'.repeat(6_000), values: { a: 'x'.repeat(1_000) } },
			'The message is too long'
		]
	])('refuses %s', (_, body, message) => {
		expect(parseUserMessage(body)).toEqual({ ok: false, message });
	});
});
