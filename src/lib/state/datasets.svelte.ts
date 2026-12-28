import { listDatasets, saveTestCase as sendTestCase } from '$lib/services/datasets';
import type { Dataset, DatasetSummary, SavedTestCase } from '$lib/types/database';
import type { ApiResult } from '$lib/utils/apiClient';
import { getErrorField, type TestCaseRequest } from '$lib/utils/dataset';

export type LoadStatus = 'loading' | 'ready' | 'failed';

// The dataset changed last comes first.
let datasets = $state.raw<DatasetSummary[]>([]);
let status = $state<LoadStatus>('loading');
let openProjectId: string | null = null;
// The request still waiting for an answer. Answers to any other request are out of date.
let latestRequest: symbol | null = null;

export function getDatasets(): DatasetSummary[] {
	return datasets;
}

export function getDatasetsStatus(): LoadStatus {
	return status;
}

export async function loadDatasets(projectId: string): Promise<void> {
	const request = Symbol();
	latestRequest = request;
	// A list that is already shown stays while it reloads, even if that fails.
	const isReload = projectId === openProjectId && status === 'ready';
	openProjectId = projectId;
	if (!isReload) {
		datasets = [];
		status = 'loading';
	}

	const result = await listDatasets(projectId);
	if (latestRequest !== request) return;
	latestRequest = null;
	if (result.ok) {
		datasets = result.data;
		status = 'ready';
	} else if (!isReload) {
		status = 'failed';
	}
}

// The user can move to another project before a save finishes.
function countSavedTestCase(dataset: Dataset): void {
	if (dataset.projectId !== openProjectId) return;
	if (status === 'ready') {
		const others = datasets.filter(({ id }) => id !== dataset.id);
		const previous = datasets.find(({ id }) => id === dataset.id);
		datasets = [{ ...dataset, testCaseCount: (previous?.testCaseCount ?? 0) + 1 }, ...others];
	}
	// A list still on its way may be older than this save, and a failed one is missing the rest.
	if (status !== 'ready' || latestRequest) loadDatasets(openProjectId);
}

function dropMissingDataset(projectId: string, datasetId: string): void {
	if (projectId !== openProjectId) return;
	datasets = datasets.filter(({ id }) => id !== datasetId);
	loadDatasets(projectId);
}

export async function saveTestCase(input: {
	projectId: string;
	request: TestCaseRequest;
}): Promise<ApiResult<SavedTestCase>> {
	const { projectId, request } = input;
	const result = await sendTestCase(request);
	if (result.ok) {
		countSavedTestCase(result.data.dataset);
		return result;
	}
	const isDatasetMissing =
		result.error.status === 404 && getErrorField(result.error.details) === 'dataset';
	if (isDatasetMissing && 'id' in request.dataset) {
		dropMissingDataset(projectId, request.dataset.id);
	}
	return result;
}
