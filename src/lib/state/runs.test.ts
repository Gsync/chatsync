import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RunDetails } from '$lib/types/database';
import { ApiClientError } from '$lib/utils/apiClient';
import type { RunStatus } from '$lib/utils/run';
import {
	getOpenRun,
	getOpenRunStatus,
	hasUpdateFailed,
	retryOpenRun,
	stopOpenRun,
	watchRun
} from './runs.svelte';

const api = vi.hoisted(() => ({ getRun: vi.fn(), stopRun: vi.fn() }));
vi.mock('$lib/services/runs', () => api);

const DATE = new Date(0);

function run(status: RunStatus): RunDetails {
	const names = { promptName: 'Reviewer', datasetName: 'Resumes' };
	const model = { provider: 'ollama', modelId: 'ollama:llama', modelName: 'llama' };
	const counts = { total: 2, finished: 0, errors: 0 };
	const times = { startedAt: DATE, endedAt: null };
	const state = { status, errorCause: null, errorMessage: null, temperature: null };
	return {
		id: 'r1',
		projectId: 'p1',
		...names,
		...model,
		...counts,
		...times,
		...state,
		results: []
	};
}

const ok = (status: RunStatus) => ({ ok: true, data: run(status) });
const failed = (status: number) => ({ ok: false, error: new ApiClientError('No', { status }) });
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
let leave: () => void;

function answerLater(): (answer: unknown) => void {
	let resolve: (answer: unknown) => void = () => {};
	api.getRun.mockReturnValueOnce(new Promise((done) => (resolve = done)));
	return (answer) => resolve(answer);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetAllMocks();
});

afterEach(() => {
	leave();
	vi.useRealTimers();
});

it('asks again after each answer until the run has ended', async () => {
	api.getRun.mockResolvedValueOnce(ok('running')).mockResolvedValue(ok('completed'));
	leave = watchRun('r1');
	await wait();
	expect(getOpenRunStatus()).toBe('ready');

	await wait(1_499);
	expect(api.getRun).toHaveBeenCalledTimes(1);
	await wait(1);
	expect(getOpenRun()?.status).toBe('completed');

	await wait(10_000);
	expect(api.getRun).toHaveBeenCalledTimes(2);
});

it('keeps the run and asks again when an update fails', async () => {
	api.getRun
		.mockResolvedValueOnce(ok('running'))
		.mockResolvedValueOnce(failed(500))
		.mockResolvedValue(ok('running'));
	leave = watchRun('r1');
	await wait(1_500);
	expect(getOpenRun()?.status).toBe('running');
	expect(hasUpdateFailed()).toBe(true);

	await wait(1_500);
	expect(hasUpdateFailed()).toBe(false);
});

it('loads again when the first load failed', async () => {
	api.getRun.mockResolvedValueOnce(failed(500)).mockResolvedValue(ok('completed'));
	leave = watchRun('r1');
	await wait();
	expect(getOpenRunStatus()).toBe('failed');

	retryOpenRun();
	await wait();
	expect(getOpenRunStatus()).toBe('ready');
});

it('stops asking for a run that does not exist', async () => {
	api.getRun.mockResolvedValue(failed(404));
	leave = watchRun('r1');
	await wait(10_000);
	expect(getOpenRunStatus()).toBe('missing');
	expect(api.getRun).toHaveBeenCalledTimes(1);
});

it('ignores a late answer once the page is left', async () => {
	const answer = answerLater();
	leave = watchRun('r1');
	leave();
	answer(ok('running'));
	await wait(10_000);
	expect(getOpenRun()).toBeNull();
	expect(api.getRun).toHaveBeenCalledTimes(1);
});

it('keeps a stopped run when an older answer arrives', async () => {
	api.getRun.mockResolvedValueOnce(ok('running'));
	leave = watchRun('r1');
	await wait();
	const answer = answerLater();
	await wait(1_500);

	api.stopRun.mockResolvedValue(ok('stopped'));
	expect(await stopOpenRun()).toBeNull();
	answer(ok('running'));
	await wait(10_000);
	expect(getOpenRun()?.status).toBe('stopped');
	expect(api.getRun).toHaveBeenCalledTimes(2);
});
