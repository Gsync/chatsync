import { expect, it } from 'vitest';
import { rubricShares } from './rubricShares';

it('returns each weight as a rounded share of the total', () => {
	const rubric = [2, 1, 1, 1, 1].map((weight) => ({ weight }));
	expect(rubricShares(rubric)).toEqual([33, 17, 17, 17, 17]);
});

it('counts a criterion without a weight as 1x', () => {
	expect(rubricShares([{ weight: 3 }, {}])).toEqual([75, 25]);
});

it('returns nothing for an empty rubric', () => {
	expect(rubricShares([])).toEqual([]);
});
