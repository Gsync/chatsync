import { beforeEach, expect, it, vi } from 'vitest';
import type { DatasetSummary, TestCaseSummary } from '$lib/types/database';
import { ApiClientError } from '$lib/utils/apiClient';
import {
	editTestCase,
	getDatasets,
	getDatasetsStatus,
	getTestCases,
	loadDatasets,
	loadTestCases,
	removeDataset,
	removeTestCase,
	saveTestCase
} from './datasets.svelte';

const api = vi.hoisted(() => ({
	listDatasets: vi.fn(),
	renameDataset: vi.fn(),
	deleteDataset: vi.fn(),
	listTestCases: vi.fn(),
	saveTestCase: vi.fn(),
	createDataset: vi.fn(),
	createTestCase: vi.fn(),
	saveTestCaseValues: vi.fn(),
	updateTestCase: vi.fn(),
	deleteTestCase: vi.fn()
}));
vi.mock('$lib/services/datasets', () => api);

const DATE = new Date(0);

function dataset(name: string, testCaseCount = 1, projectId = 'p1'): DatasetSummary {
	return { id: name, name, projectId, testCaseCount, createdAt: DATE, updatedAt: DATE };
}

function testCase(id: string, datasetId: string): TestCaseSummary {
	const texts = { name: id, note: '', variableNames: ['resume'] };
	const message = { messageKind: 'template' as const, templateNames: ['resume'] };
	return { id, datasetId, ...texts, ...message, createdAt: DATE, updatedAt: DATE };
}

const ok = (data?: unknown) => ({ ok: true, data });
const failed = (status: number, details?: unknown) => ({
	ok: false,
	error: new ApiClientError('No', { status, details })
});
const counts = (): [string, number][] =>
	getDatasets().map(({ name, testCaseCount }) => [name, testCaseCount]);
const testCaseIds = (): string[] => getTestCases().map(({ id }) => id);

function save(datasetId: string, projectId = 'p1') {
	const request = {
		messageId: 'm1',
		modelId: 'ollama:first',
		name: 'Career gap',
		note: '',
		dataset: { id: datasetId }
	};
	return saveTestCase({ projectId, request });
}

function answerSaveWith(saved: DatasetSummary): void {
	api.saveTestCase.mockResolvedValueOnce(
		ok({ testCase: testCase('new', saved.id), dataset: saved })
	);
}

beforeEach(async () => {
	vi.resetAllMocks();
	api.listDatasets.mockResolvedValue(ok([dataset('a'), dataset('b', 2)]));
	await loadDatasets('p1');
});

it('moves the dataset of a saved test case to the front', async () => {
	answerSaveWith(dataset('b'));
	await save('b');
	expect(counts()).toEqual([
		['b', 3],
		['a', 1]
	]);

	answerSaveWith(dataset('c'));
	await save('c');
	expect(counts()).toEqual([
		['c', 1],
		['b', 3],
		['a', 1]
	]);
});

it('ignores a list that arrives after another project opens', async () => {
	const late = Promise.withResolvers<unknown>();
	api.listDatasets.mockReturnValueOnce(late.promise);
	const earlier = loadDatasets('p1');
	api.listDatasets.mockResolvedValueOnce(ok([dataset('other', 1, 'p2')]));
	await loadDatasets('p2');
	late.resolve(ok([dataset('a')]));
	await earlier;

	expect(counts()).toEqual([['other', 1]]);
});

it('ignores a save that finishes after another project opens', async () => {
	const late = Promise.withResolvers<unknown>();
	api.saveTestCase.mockReturnValueOnce(late.promise);
	const earlier = save('b');
	api.listDatasets.mockResolvedValueOnce(ok([]));
	await loadDatasets('p2');
	late.resolve(ok({ testCase: testCase('new', 'b'), dataset: dataset('b') }));
	await earlier;

	expect(counts()).toEqual([]);
});

it('drops a dataset that a save finds gone, and loads the list again', async () => {
	const reload = Promise.withResolvers<unknown>();
	api.listDatasets.mockReturnValueOnce(reload.promise);
	api.saveTestCase.mockResolvedValue(failed(404, { field: 'dataset' }));
	await save('b');

	expect(counts()).toEqual([['a', 1]]);
	expect(api.listDatasets).toHaveBeenCalledTimes(2);

	reload.resolve(failed(500));
	await reload.promise;
	expect(getDatasetsStatus()).toBe('ready');
	expect(counts()).toEqual([['a', 1]]);
});

it('moves the dataset to the front after an edit or a delete of a test case', async () => {
	const first = testCase('t1', 'b');
	api.listTestCases.mockResolvedValue(ok([first, testCase('t2', 'b')]));
	await loadTestCases('b');

	api.updateTestCase.mockResolvedValue(ok({ ...first, name: 'Edited' }));
	await editTestCase(first, { name: 'Edited', note: '', updatedAt: DATE.toISOString() });
	expect(counts()).toEqual([
		['b', 2],
		['a', 1]
	]);

	answerSaveWith(dataset('a'));
	await save('a');
	api.deleteTestCase.mockResolvedValue(ok());
	await removeTestCase(first);
	expect(counts()).toEqual([
		['b', 1],
		['a', 2]
	]);
	expect(testCaseIds()).toEqual(['t2']);
});

it('ignores test cases that arrive after another dataset opens', async () => {
	const late = Promise.withResolvers<unknown>();
	api.listTestCases.mockReturnValueOnce(late.promise);
	const earlier = loadTestCases('a');
	api.listTestCases.mockResolvedValueOnce(ok([testCase('t2', 'b')]));
	await loadTestCases('b');
	late.resolve(ok([testCase('t1', 'a')]));
	await earlier;

	expect(testCaseIds()).toEqual(['t2']);
});

it('counts a delete of something already deleted elsewhere as done', async () => {
	api.deleteDataset.mockResolvedValue(failed(404));
	expect((await removeDataset(dataset('a'))).ok).toBe(true);
	expect(counts()).toEqual([['b', 2]]);

	const target = testCase('t1', 'b');
	api.listTestCases.mockResolvedValue(ok([target, testCase('t2', 'b')]));
	await loadTestCases('b');
	api.deleteTestCase.mockResolvedValue(failed(404));
	expect((await removeTestCase(target)).ok).toBe(true);
	expect(testCaseIds()).toEqual(['t2']);
});

it('loads the list again after a refused edit, without hiding it', async () => {
	const first = testCase('t1', 'b');
	api.listTestCases.mockResolvedValue(ok([first]));
	await loadTestCases('b');
	const reload = Promise.withResolvers<unknown>();
	api.listTestCases.mockReturnValueOnce(reload.promise);
	api.updateTestCase.mockResolvedValue(failed(409, { reason: 'changed' }));

	await editTestCase(first, { name: 'Mine', note: '', updatedAt: DATE.toISOString() });
	expect(testCaseIds()).toEqual(['t1']);
	reload.resolve(ok([first, testCase('t2', 'b')]));
	await vi.waitFor(() => expect(testCaseIds()).toEqual(['t1', 't2']));
});
