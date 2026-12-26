import type { Project } from '$lib/types/database';
import { safeRequestJson, type ApiResult } from '$lib/utils/apiClient';

function sendName(
	url: string,
	method: 'POST' | 'PATCH',
	name: string
): Promise<ApiResult<Project>> {
	return safeRequestJson<Project>(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ name })
	});
}

export function createProject(name: string): Promise<ApiResult<Project>> {
	return sendName('/api/projects', 'POST', name);
}

export function renameProject(id: string, name: string): Promise<ApiResult<Project>> {
	return sendName(`/api/projects/${id}`, 'PATCH', name);
}

export function deleteProject(id: string): Promise<ApiResult<{ nextProjectId: string }>> {
	return safeRequestJson(`/api/projects/${id}`, { method: 'DELETE' });
}
