import type {
	Dataset,
	DatasetSummary,
	SavedTestCase,
	TestCase,
	TestCaseSummary
} from '$lib/types/database';
import { safeRequestJson, type ApiResult } from '$lib/utils/apiClient';
import type { NewTestCase, TestCaseEdit, TestCaseRequest } from '$lib/utils/dataset';
import type { Additions } from '$lib/utils/testCaseInputs';

type ValuesEdit = { updatedAt: string; values: Additions };

function sendJson<T>(
	url: string,
	method: 'POST' | 'PATCH',
	body: TestCaseRequest | NewTestCase | TestCaseEdit | ValuesEdit | { name: string }
): Promise<ApiResult<T>> {
	return safeRequestJson<T>(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
}

export function listDatasets(projectId: string): Promise<ApiResult<DatasetSummary[]>> {
	return safeRequestJson<DatasetSummary[]>(`/api/datasets?projectId=${projectId}`);
}

export function createDataset(projectId: string, name: string): Promise<ApiResult<Dataset>> {
	const body = { projectId, name };
	return sendJson<Dataset>('/api/datasets', 'POST', body);
}

export function renameDataset(id: string, name: string): Promise<ApiResult<Dataset>> {
	return sendJson<Dataset>(`/api/datasets/${id}`, 'PATCH', { name });
}

export function deleteDataset(id: string): Promise<ApiResult<void>> {
	return safeRequestJson<void>(`/api/datasets/${id}`, { method: 'DELETE' });
}

export function listTestCases(datasetId: string): Promise<ApiResult<TestCaseSummary[]>> {
	return safeRequestJson<TestCaseSummary[]>(`/api/datasets/${datasetId}/test-cases`);
}

export function saveTestCase(request: TestCaseRequest): Promise<ApiResult<SavedTestCase>> {
	return sendJson<SavedTestCase>('/api/test-cases', 'POST', request);
}

export function createTestCase(
	datasetId: string,
	values: NewTestCase
): Promise<ApiResult<SavedTestCase>> {
	return sendJson<SavedTestCase>(`/api/datasets/${datasetId}/test-cases`, 'POST', values);
}

export function getTestCase(id: string): Promise<ApiResult<TestCase>> {
	return safeRequestJson<TestCase>(`/api/test-cases/${id}`);
}

export function updateTestCase(
	id: string,
	edit: TestCaseEdit
): Promise<ApiResult<TestCaseSummary>> {
	return sendJson<TestCaseSummary>(`/api/test-cases/${id}`, 'PATCH', edit);
}

export function saveTestCaseValues(
	id: string,
	edit: ValuesEdit
): Promise<ApiResult<TestCaseSummary>> {
	return sendJson<TestCaseSummary>(`/api/test-cases/${id}/values`, 'PATCH', edit);
}

export function deleteTestCase(id: string): Promise<ApiResult<void>> {
	return safeRequestJson<void>(`/api/test-cases/${id}`, { method: 'DELETE' });
}
