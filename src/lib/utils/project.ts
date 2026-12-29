export const LAST_PROJECT_COOKIE = 'last_project';

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export function lastProjectCookie(projectId: string): string {
	return `${LAST_PROJECT_COOKIE}=${projectId}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
}

export type ProjectSection = 'playground' | 'prompts' | 'datasets' | 'runs';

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

function countLabel(count: number, noun: string): string {
	return `its ${count} ${noun}${count === 1 ? '' : 's'}`;
}

// A prompt, dataset or run count of null means that list couldn't be loaded.
export function getDeleteMessage(input: {
	name: string;
	chatCount: number;
	promptCount: number | null;
	datasetCount: number | null;
	runCount: number | null;
	hasActiveRun: boolean;
}): string {
	const { name, chatCount, promptCount, datasetCount, runCount, hasActiveRun } = input;
	const parts = [`"${name}"`];
	if (chatCount > 0) parts.push(countLabel(chatCount, 'chat'));
	if (promptCount === null) parts.push('any saved prompts');
	else if (promptCount > 0) parts.push(countLabel(promptCount, 'prompt'));
	if (datasetCount === null) parts.push('any datasets');
	else if (datasetCount > 0) parts.push(countLabel(datasetCount, 'dataset'));
	if (runCount === null) parts.push('any runs');
	else if (runCount > 0) parts.push(countLabel(runCount, 'run'));

	const last = parts.pop()!;
	const subject = parts.length > 0 ? `${parts.join(', ')} and ${last}` : last;
	const activeRun = hasActiveRun ? ' Its active run will stop.' : '';
	return `${subject} will be permanently deleted.${activeRun} This can't be undone.`;
}
