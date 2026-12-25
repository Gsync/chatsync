export function rubricShares(rubric: { weight?: number }[]): number[] {
	const weights = rubric.map(({ weight }) => weight ?? 1);
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	return weights.map((weight) => Math.round((weight / total) * 100));
}
