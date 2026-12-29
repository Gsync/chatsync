import { expect, it } from 'vitest';
import { listValueNames } from './testCaseInputs';

it('lists used values in the order of the template, then the others', () => {
	const inputs = { plainText: null, template: '{{job}} {{cv}} {{gone}}' };
	const variableValues = { z: '1', cv: '2', a: '3', job: '4' };
	expect(listValueNames({ ...inputs, variableValues })).toEqual(['job', 'cv', 'a', 'z']);
});
