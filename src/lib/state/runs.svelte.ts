import { deleteRun, getRun, listRuns, stopRun } from '$lib/services/runs';
import type { RunDetails, RunSummary } from '$lib/types/database';
import type { ApiClientError, ApiResult } from '$lib/utils/apiClient';
import type { LoadStatus } from './datasets.svelte';

const UPDATE_MS = 1_500;
const LIST_UPDATE_MS = 3_000;

// The runs of the open project, newest first.
let runs = $state.raw<RunSummary[]>([]);
let status = $state<LoadStatus>('loading');
let openProjectId: string | null = null;
// The request still waiting for an answer. Answers to any other request are out of date.
let latestRequest: symbol | null = null;

// The run whose page is open.
let openRun = $state.raw<RunDetails | null>(null);
let openRunStatus = $state<LoadStatus | 'missing'>('loading');
let updateFailed = $state(false);
let openRunId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export function getRuns(): RunSummary[] {
	return runs;
}

export function getRunsStatus(): LoadStatus {
	return status;
}

export async function loadRuns(projectId: string): Promise<void> {
	const request = Symbol();
	latestRequest = request;
	// A list that is already shown stays while it reloads, even if that fails.
	const isReload = projectId === openProjectId && status === 'ready';
	openProjectId = projectId;
	if (!isReload) {
		runs = [];
		status = 'loading';
	}

	const result = await listRuns(projectId);
	if (latestRequest !== request) return;
	latestRequest = null;
	if (result.ok) {
		runs = result.data;
		status = 'ready';
	} else if (!isReload) {
		status = 'failed';
	}
}

// Returns the function that stops the updates. Each one waits for the last, because loadRuns()
// ignores an answer once a newer request has started.
export function watchRuns(projectId: string): () => void {
	let isStopped = false;
	let listTimer: ReturnType<typeof setTimeout>;
	async function update(): Promise<void> {
		await loadRuns(projectId);
		if (!isStopped) listTimer = setTimeout(update, LIST_UPDATE_MS);
	}
	listTimer = setTimeout(update, LIST_UPDATE_MS);
	return () => {
		isStopped = true;
		clearTimeout(listTimer);
	};
}

export async function removeRun(run: RunSummary): Promise<ApiResult<void>> {
	const result = await deleteRun(run.id);
	// Already deleted elsewhere, which is what the user asked for.
	const isGone = !result.ok && result.error.status === 404;
	if (!result.ok && !isGone) return result;
	// The user can move to another project before the delete finishes.
	if (run.projectId === openProjectId) {
		runs = runs.filter(({ id }) => id !== run.id);
		// A list still on its way may be older than this change.
		if (latestRequest) loadRuns(run.projectId);
	}
	return { ok: true, data: undefined };
}

export function getOpenRun(): RunDetails | null {
	return openRun;
}

export function getOpenRunStatus(): LoadStatus | 'missing' {
	return openRunStatus;
}

export function hasUpdateFailed(): boolean {
	return updateFailed;
}

function showRun(run: RunDetails): void {
	openRun = run;
	openRunStatus = 'ready';
	updateFailed = false;
}

async function updateOpenRun(id: string): Promise<void> {
	const result = await getRun(id);
	// The page was left, or Stop has ended the run since this was asked.
	if (openRunId !== id || (openRun && openRun.status !== 'running')) return;
	if (result.ok) showRun(result.data);
	else if (result.error.status === 404) openRunStatus = 'missing';
	else if (openRun) updateFailed = true;
	else openRunStatus = 'failed';
	if (openRunStatus === 'ready' && openRun?.status === 'running') {
		timer = setTimeout(updateOpenRun, UPDATE_MS, id);
	}
}

export function retryOpenRun(): void {
	if (!openRunId) return;
	openRunStatus = 'loading';
	updateFailed = false;
	updateOpenRun(openRunId);
}

// Returns the function that stops the updates.
export function watchRun(id: string): () => void {
	openRunId = id;
	openRun = null;
	retryOpenRun();
	return () => {
		clearTimeout(timer);
		if (openRunId === id) openRunId = null;
	};
}

export async function stopOpenRun(): Promise<ApiClientError | null> {
	const id = openRunId;
	if (!id) return null;
	const result = await stopRun(id);
	if (!result.ok) return result.error;
	if (openRunId === id) showRun(result.data);
	return null;
}
