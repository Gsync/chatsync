export const LAST_PROJECT_COOKIE = 'last_project';

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export function lastProjectCookie(projectId: string): string {
	return `${LAST_PROJECT_COOKIE}=${projectId}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
}

const MAX_NAME_LENGTH = 60;

export type ProjectNameResult = { ok: true; name: string } | { ok: false; message: string };

export function parseProjectName(value: unknown): ProjectNameResult {
	const name = typeof value === 'string' ? value.trim() : '';
	if (!name) return { ok: false, message: 'Enter a project name.' };
	if (name.length > MAX_NAME_LENGTH) return { ok: false, message: 'Use 60 characters or fewer.' };
	return { ok: true, name };
}
