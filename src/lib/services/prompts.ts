import type { Prompt } from '$lib/types/database';
import { safeRequestJson, type ApiResult } from '$lib/utils/apiClient';
import type { PromptValues } from '$lib/utils/prompt';

function sendPrompt(
	url: string,
	method: 'POST' | 'PATCH',
	body: PromptValues & { projectId?: string }
): Promise<ApiResult<Prompt>> {
	return safeRequestJson<Prompt>(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
}

export function listPrompts(projectId: string): Promise<ApiResult<Prompt[]>> {
	return safeRequestJson<Prompt[]>(`/api/prompts?projectId=${projectId}`);
}

export function createPrompt(projectId: string, values: PromptValues): Promise<ApiResult<Prompt>> {
	return sendPrompt('/api/prompts', 'POST', { projectId, ...values });
}

export function updatePrompt(id: string, values: PromptValues): Promise<ApiResult<Prompt>> {
	return sendPrompt(`/api/prompts/${id}`, 'PATCH', values);
}

export function deletePrompt(id: string): Promise<ApiResult<void>> {
	return safeRequestJson<void>(`/api/prompts/${id}`, { method: 'DELETE' });
}
