export const LAST_PROJECT_COOKIE = 'last_project';

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export function lastProjectCookie(projectId: string): string {
	return `${LAST_PROJECT_COOKIE}=${projectId}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
}

const MAX_NAME_LENGTH = 60;

export type NameResult = { ok: true; name: string } | { ok: false; message: string };

export function parseProjectName(value: unknown): NameResult {
	return parseName(value, 'Enter a project name.');
}

export function parseName(value: unknown, blankMessage: string): NameResult {
	const name = typeof value === 'string' ? value.trim() : '';
	if (!name) return { ok: false, message: blankMessage };
	if (name.length > MAX_NAME_LENGTH) return { ok: false, message: 'Use 60 characters or fewer.' };
	return { ok: true, name };
}

export function getDeleteBlockedReason(input: {
	projectCount: number;
	isBusy: boolean;
}): string | null {
	if (input.projectCount < 2) return 'You need at least one project.';
	return input.isBusy ? 'Wait for all panes to finish.' : null;
}

export function getDeleteMessage(name: string, chatCount: number): string {
	const chats = chatCount === 1 ? 'its 1 chat' : `its ${chatCount} chats`;
	const subject = chatCount === 0 ? `"${name}"` : `"${name}" and ${chats}`;
	return `${subject} will be permanently deleted. This can't be undone.`;
}
