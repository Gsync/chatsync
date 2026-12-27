import { createPrompt, deletePrompt, listPrompts, updatePrompt } from '$lib/services/prompts';
import type { Prompt } from '$lib/types/database';
import type { ApiResult } from '$lib/utils/apiClient';
import type { PromptValues } from '$lib/utils/prompt';

export type PromptsStatus = 'loading' | 'ready' | 'failed';

let prompts = $state.raw<Prompt[]>([]);
let status = $state<PromptsStatus>('loading');
let openProjectId: string | null = null;
// Answers to any earlier request are out of date.
let latestRequest: symbol | null = null;

export function getPrompts(): Prompt[] {
	return prompts;
}

export function getPromptsStatus(): PromptsStatus {
	return status;
}

export async function loadPrompts(projectId: string): Promise<void> {
	const request = Symbol();
	latestRequest = request;
	if (projectId !== openProjectId) prompts = [];
	openProjectId = projectId;
	status = 'loading';

	const result = await listPrompts(projectId);
	if (latestRequest !== request) return;
	status = result.ok ? 'ready' : 'failed';
	if (result.ok) prompts = sortByName(result.data);
}

function sortByName(unsorted: Prompt[]): Prompt[] {
	return [...unsorted].sort((a, b) => a.name.localeCompare(b.name));
}

// The user can move to another project before a save or delete finishes.
function applyChange(changed: Prompt, saved: Prompt | null): void {
	if (changed.projectId !== openProjectId) return;
	// A list still on its way may be older than this change, and a failed one is missing the rest.
	if (status !== 'ready') {
		loadPrompts(openProjectId);
		return;
	}
	const others = prompts.filter(({ id }) => id !== changed.id);
	prompts = saved ? sortByName([...others, saved]) : others;
}

export async function savePrompt(input: {
	projectId: string;
	target: Prompt | null;
	values: PromptValues;
}): Promise<ApiResult<Prompt>> {
	const { projectId, target, values } = input;
	const result = target
		? await updatePrompt(target.id, values)
		: await createPrompt(projectId, values);
	if (result.ok) applyChange(result.data, result.data);
	else if (target && result.error.status === 404) applyChange(target, null);
	return result;
}

export async function removePrompt(prompt: Prompt): Promise<ApiResult<void>> {
	const result = await deletePrompt(prompt.id);
	// Already deleted elsewhere, which is what the user asked for.
	const isGone = !result.ok && result.error.status === 404;
	if (!result.ok && !isGone) return result;
	applyChange(prompt, null);
	return { ok: true, data: undefined };
}
