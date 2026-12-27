const DAY_IN_MS = 1000 * 60 * 60 * 24;

export function formatDay(date: Date | string): string {
	const day = new Date(date);
	const days = Math.floor((Date.now() - day.getTime()) / DAY_IN_MS);
	// Below zero when the server's clock is ahead.
	if (days <= 0) return 'Today';
	if (days === 1) return 'Yesterday';
	if (days < 7) return `${days} days ago`;
	return day.toLocaleDateString();
}
