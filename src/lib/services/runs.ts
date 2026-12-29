import type { ResultDetails, RunDetails, RunSummary } from '$lib/types/database';
import { safeRequestJson, type ApiResult } from '$lib/utils/apiClient';
import type { RunRequest } from '$lib/utils/run';
import type { RunOptions } from '$lib/utils/runSetup';

export function listRuns(projectId: string): Promise<ApiResult<RunSummary[]>> {
	return safeRequestJson<RunSummary[]>(`/api/runs?projectId=${projectId}`);
}

export function startRun(request: RunRequest): Promise<ApiResult<{ id: string }>> {
	return safeRequestJson<{ id: string }>('/api/runs', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(request)
	});
}

export function getRun(id: string): Promise<ApiResult<RunDetails>> {
	return safeRequestJson<RunDetails>(`/api/runs/${id}`);
}

export function stopRun(id: string): Promise<ApiResult<RunDetails>> {
	return safeRequestJson<RunDetails>(`/api/runs/${id}/stop`, { method: 'POST' });
}

export function deleteRun(id: string): Promise<ApiResult<void>> {
	return safeRequestJson<void>(`/api/runs/${id}`, { method: 'DELETE' });
}

export function getResult(runId: string, resultId: string): Promise<ApiResult<ResultDetails>> {
	return safeRequestJson<ResultDetails>(`/api/runs/${runId}/results/${resultId}`);
}

export function getRunOptions(datasetId: string): Promise<ApiResult<RunOptions>> {
	return safeRequestJson<RunOptions>(`/api/datasets/${datasetId}/run-options`);
}
