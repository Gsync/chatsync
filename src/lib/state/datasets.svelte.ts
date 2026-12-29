import {
	createDataset as sendNewDataset,
	createTestCase as sendNewTestCase,
	deleteDataset as sendDelete,
	deleteTestCase as sendTestCaseDelete,
	listDatasets,
	listTestCases,
	renameDataset as sendRename,
	saveTestCase as sendTestCase,
	saveTestCaseValues as sendTestCaseValues,
	updateTestCase as sendTestCaseUpdate
} from '$lib/services/datasets';
import type { Dataset, DatasetSummary, SavedTestCase, TestCaseSummary } from '$lib/types/database';
import type { ApiResult } from '$lib/utils/apiClient';
import {
	getErrorField,
	isOutOfDate,
	type NewTestCase,
	type TestCaseEdit,
	type TestCaseRequest
} from '$lib/utils/dataset';
import type { Additions } from '$lib/utils/testCaseInputs';

export type LoadStatus = 'loading' | 'ready' | 'failed';
type TestCaseRef = Pick<TestCaseSummary, 'id' | 'datasetId'>;

// The dataset changed last comes first.
let datasets = $state.raw<DatasetSummary[]>([]);
let status = $state<LoadStatus>('loading');
let openProjectId: string | null = null;
// The request still waiting for an answer. Answers to any other request are out of date.
let latestRequest: symbol | null = null;

// The test cases of the open dataset, newest first.
let testCases = $state.raw<TestCaseSummary[]>([]);
let testCasesStatus = $state<LoadStatus>('loading');
let openDatasetId: string | null = null;
let latestTestCasesRequest: symbol | null = null;

export function getDatasets(): DatasetSummary[] {
	return datasets;
}

export function getDatasetsStatus(): LoadStatus {
	return status;
}

export function getTestCases(): TestCaseSummary[] {
	return testCases;
}

export function getTestCasesStatus(): LoadStatus {
	return testCasesStatus;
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

// A list still on its way may be older than a change, and a failed one is missing the rest.
function reloadIfOutOfDate(projectId: string): void {
	if (status !== 'ready' || latestRequest) loadDatasets(projectId);
}

// The user can move to another project before a change finishes.
function moveToFront(dataset: Dataset, addedTestCases: number): void {
	if (dataset.projectId !== openProjectId) return;
	if (status === 'ready') {
		const others = datasets.filter(({ id }) => id !== dataset.id);
		const previous = datasets.find(({ id }) => id === dataset.id);
		const testCaseCount = (previous?.testCaseCount ?? 0) + addedTestCases;
		datasets = [{ ...dataset, testCaseCount }, ...others];
	}
	reloadIfOutOfDate(openProjectId);
}

function removeFromList(dataset: Dataset): void {
	if (dataset.projectId !== openProjectId) return;
	datasets = datasets.filter(({ id }) => id !== dataset.id);
	reloadIfOutOfDate(openProjectId);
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
		moveToFront(result.data.dataset, 1);
		return result;
	}
	const { error } = result;
	if (getErrorField(error.details) !== 'dataset') return result;
	if (error.status === 404 && 'id' in request.dataset) {
		dropMissingDataset(projectId, request.dataset.id);
	}
	// Another tab created a dataset with this name, so the user must be able to choose it.
	if (error.status === 409 && projectId === openProjectId) loadDatasets(projectId);
	return result;
}

export async function createDataset(projectId: string, name: string): Promise<ApiResult<Dataset>> {
	const result = await sendNewDataset(projectId, name);
	if (result.ok) moveToFront(result.data, 0);
	return result;
}

export async function renameDataset(dataset: Dataset, name: string): Promise<ApiResult<Dataset>> {
	const result = await sendRename(dataset.id, name);
	if (result.ok) moveToFront(result.data, 0);
	else if (result.error.status === 404) removeFromList(dataset);
	return result;
}

export async function removeDataset(dataset: Dataset): Promise<ApiResult<void>> {
	const result = await sendDelete(dataset.id);
	// Already deleted elsewhere, which is what the user asked for.
	const isGone = !result.ok && result.error.status === 404;
	if (!result.ok && !isGone) return result;
	removeFromList(dataset);
	return { ok: true, data: undefined };
}

// Another tab may have added or deleted some, and the delete question uses this count.
function setTestCaseCount(datasetId: string, testCaseCount: number): void {
	datasets = datasets.map((dataset) =>
		dataset.id === datasetId ? { ...dataset, testCaseCount } : dataset
	);
}

export async function loadTestCases(datasetId: string): Promise<void> {
	const request = Symbol();
	latestTestCasesRequest = request;
	// As in loadDatasets(), a list that is already shown stays while it reloads.
	const isReload = datasetId === openDatasetId && testCasesStatus === 'ready';
	openDatasetId = datasetId;
	if (!isReload) {
		testCases = [];
		testCasesStatus = 'loading';
	}

	const result = await listTestCases(datasetId);
	if (latestTestCasesRequest !== request) return;
	latestTestCasesRequest = null;
	if (result.ok) {
		testCases = result.data;
		testCasesStatus = 'ready';
		setTestCaseCount(datasetId, result.data.length);
		return;
	}
	if (!isReload) testCasesStatus = 'failed';
	// The dataset was deleted elsewhere.
	if (result.error.status === 404) {
		datasets = datasets.filter(({ id }) => id !== datasetId);
	}
}

// The user can open another dataset before a change finishes.
function changeTestCases(
	datasetId: string,
	change: (list: TestCaseSummary[]) => TestCaseSummary[]
): void {
	if (datasetId !== openDatasetId) return;
	testCases = change(testCases);
	// A list still on its way may be older than this change.
	if (latestTestCasesRequest) loadTestCases(datasetId);
}

function touchDataset(datasetId: string, updatedAt: Date, addedTestCases: number): void {
	const dataset = datasets.find(({ id }) => id === datasetId);
	if (dataset) moveToFront({ ...dataset, updatedAt }, addedTestCases);
	else if (openProjectId) reloadIfOutOfDate(openProjectId);
}

function dropTestCase(target: TestCaseSummary): void {
	changeTestCases(target.datasetId, (list) => list.filter(({ id }) => id !== target.id));
	touchDataset(target.datasetId, new Date(), -1);
}

// Nothing changed in this tab, so the dataset keeps its date and place. The edit dialog stays open,
// so the user can try again after the test case has left the list.
function dropMissingTestCase({ id, datasetId }: TestCaseRef): void {
	if (!testCases.some((testCase) => testCase.id === id)) return;
	changeTestCases(datasetId, (list) => list.filter((testCase) => testCase.id !== id));
	setTestCaseCount(datasetId, testCases.length);
}

export async function addTestCase(input: {
	projectId: string;
	datasetId: string;
	values: NewTestCase;
}): Promise<ApiResult<SavedTestCase>> {
	const { projectId, datasetId, values } = input;
	const result = await sendNewTestCase(datasetId, values);
	if (result.ok) {
		const { testCase, dataset } = result.data;
		changeTestCases(datasetId, (list) => [testCase, ...list]);
		moveToFront(dataset, 1);
	} else if (result.error.status === 404) {
		dropMissingDataset(projectId, datasetId);
	}
	return result;
}

function applyEdit(target: TestCaseRef, result: ApiResult<TestCaseSummary>): void {
	const { datasetId } = target;
	if (result.ok) {
		const saved = result.data;
		changeTestCases(datasetId, (list) =>
			list.map((testCase) => (testCase.id === saved.id ? saved : testCase))
		);
		touchDataset(datasetId, saved.updatedAt, 0);
		return;
	}
	const { status, details } = result.error;
	if (status === 404) dropMissingTestCase(target);
	if (isOutOfDate(details) && datasetId === openDatasetId) loadTestCases(datasetId);
}

export async function editTestCase(
	target: TestCaseSummary,
	edit: TestCaseEdit
): Promise<ApiResult<TestCaseSummary>> {
	const result = await sendTestCaseUpdate(target.id, edit);
	applyEdit(target, result);
	return result;
}

export async function saveTestCaseValues(
	target: TestCaseRef,
	edit: { updatedAt: string; values: Additions }
): Promise<ApiResult<TestCaseSummary>> {
	const result = await sendTestCaseValues(target.id, edit);
	applyEdit(target, result);
	return result;
}

export async function removeTestCase(target: TestCaseSummary): Promise<ApiResult<void>> {
	const result = await sendTestCaseDelete(target.id);
	// Already deleted elsewhere, which is what the user asked for.
	const isGone = !result.ok && result.error.status === 404;
	if (!result.ok && !isGone) return result;
	dropTestCase(target);
	return { ok: true, data: undefined };
}
