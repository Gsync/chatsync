import { describe, expect, it } from 'vitest';
import {
	haveInputsChanged,
	INPUTS_TOO_LONG,
	listValueNames,
	mergeValues,
	parseAdditions,
	parseInputs,
	tidyInputs
} from './testCaseInputs';

it('lists used values in the order of the template, then the others', () => {
	const inputs = { plainText: null, template: '{{job}} {{cv}} {{gone}}' };
	const variableValues = { z: '1', cv: '2', a: '3', job: '4' };
	expect(listValueNames({ ...inputs, variableValues })).toEqual(['job', 'cv', 'a', 'z']);
});

const parse = (input: object) => parseInputs({ variableValues: {}, ...input });

describe('inputs', () => {
	it('trims the message, keeps values exactly and leaves out blank ones', () => {
		const variableValues = { cv: ' Priya \n', job: ' \n' };
		expect(parse({ template: ' Review  {{cv}}\n', variableValues })).toEqual({
			ok: true,
			inputs: { plainText: null, template: 'Review  {{cv}}', variableValues: { cv: ' Priya \n' } }
		});
	});

	it('keeps values that the message does not use', () => {
		const variableValues = { cv: 'Priya' };
		expect(parse({ plainText: 'Hi {{cv}}', variableValues })).toMatchObject({
			ok: true,
			inputs: { plainText: 'Hi {{cv}}', variableValues }
		});
	});

	it.each([
		['nothing', {}, 'values'],
		['only blank values', { variableValues: { cv: ' ' } }, 'values'],
		['a blank message', { plainText: ' ', variableValues: { cv: 'x' } }, 'message'],
		['both kinds of message', { plainText: 'a', template: '{{b}}' }, 'message'],
		['a template without a variable', { template: 'Hi {{my cv}}' }, 'message'],
		['an invalid name', { variableValues: { 'my cv': 'x' } }, 'values'],
		['a name with spaces around it', { variableValues: { ' cv': 'x' } }, 'values'],
		['a value that is not text', { variableValues: { cv: 1 } }, 'values'],
		['a list of values', { plainText: 'a', variableValues: ['x'] }, 'values']
	])('refuses %s', (_, input, field) => {
		expect(parse(input)).toMatchObject({ ok: false, field });
	});

	it('accepts 200,000 characters in all, but not one more', () => {
		const inputs = (length: number) => ({
			plainText: 'a'.repeat(100_000),
			variableValues: { cv: '語'.repeat(length) }
		});
		expect(parse(inputs(100_000)).ok).toBe(true);
		expect(parse(inputs(100_001))).toEqual({
			ok: false,
			field: 'values',
			message: INPUTS_TOO_LONG
		});
	});

	it('refuses a template that would become too long', () => {
		const template = '{{cv}}'.repeat(100);
		expect(parse({ template, variableValues: { cv: 'a'.repeat(100_000) } }).ok).toBe(false);
	});
});

describe('changed inputs', () => {
	const original = {
		plainText: null,
		template: 'Review {{cv}}',
		variableValues: { cv: 'a', b: 'c' }
	};

	it('ignores empty fields and the spaces around the message', () => {
		const variableValues = { ...original.variableValues, job: ' ' };
		const form = { plainText: null, template: ' Review {{cv}}\n', variableValues };
		expect(haveInputsChanged(tidyInputs(form), original)).toBe(false);
	});

	it.each([
		['the same in another order', { variableValues: { b: 'c', cv: 'a' } }, false],
		['another value', { variableValues: { cv: 'x', b: 'c' } }, true],
		['one more value', { variableValues: { cv: 'a', b: 'c', d: 'e' } }, true],
		['one value less', { variableValues: { cv: 'a' } }, true],
		['the same text as plain text', { plainText: 'Review {{cv}}', template: null }, true]
	])('notices %s', (_, change, expected) => {
		expect(haveInputsChanged({ ...original, ...change }, original)).toBe(expected);
	});
});

describe('added values', () => {
	const values = { cv: ' Priya ', constructor: 'x' };

	it('copies a match and keeps its source', () => {
		const additions = { resume: { source: 'cv' }, job: { text: ' PM ' } };
		expect(mergeValues(values, additions)).toEqual({
			ok: true,
			values: { ...values, resume: ' Priya ', job: ' PM ' }
		});
	});

	it.each([
		['a source that does not exist', { resume: { source: 'toString' } }],
		['a blank text', { job: { text: ' ' } }]
	])('refuses %s', (_, additions) => {
		expect(mergeValues(values, additions).ok).toBe(false);
	});

	it.each([
		['both a source and a text', { cv: { source: 'a', text: 'b' } }],
		['neither', { cv: {} }],
		['an invalid name', { 'my cv': { text: 'a' } }],
		['something else', 'cv']
	])('does not read %s', (_, input) => {
		expect(parseAdditions(input)).toBeNull();
	});
});
