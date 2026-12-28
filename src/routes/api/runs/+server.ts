import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { startRun } from '$lib/server/services/run/runner';
import { listRuns, type RunRefusal } from '$lib/server/services/run/store';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import type { ApiErrorCode } from '$lib/types/api';
import { DATASET_MISSING } from '$lib/utils/dataset';
import { parseRunRequest } from '$lib/utils/run';
import type { RequestHandler } from './$types';

type Failure = { status: number; code: ApiErrorCode; message: string; details?: unknown };

function describeRefusal(refusal: RunRefusal): Failure {
	switch (refusal.status) {
		case 'dataset_not_found':
			return { status: 404, code: 'NOT_FOUND', message: DATASET_MISSING };
		case 'invalid':
			return { status: 400, code: 'BAD_REQUEST', message: refusal.message };
		case 'changed':
			return {
				status: 409,
				code: 'CONFLICT',
				message: 'Something changed since this dialog was opened.',
				details: { reason: 'changed', changes: refusal.changes }
			};
		case 'active':
			return {
				status: 409,
				code: 'CONFLICT',
				message: 'Another run is active.',
				details: { reason: 'active', activeRun: refusal.activeRun }
			};
	}
}

export const GET: RequestHandler = async ({ request, url, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const projectId = url.searchParams.get('projectId');
		if (!projectId) {
			return apiFail('BAD_REQUEST', 'Missing projectId', { status: 400, headers, requestId });
		}
		const runs = await listRuns(projectId, locals.user!.id);
		if (!runs) {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		return apiOk(runs, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to list runs: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load runs', { status: 500, headers, requestId });
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const parsed = parseRunRequest(body ?? {});
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, { status: 400, headers, requestId });
		}

		const result = await startRun({ userId: locals.user!.id, request: parsed.request });
		if (result.status !== 'started') {
			const { status, code, message, details } = describeRefusal(result);
			return apiFail(code, message, { status, headers, requestId, details });
		}
		return apiOk({ id: result.id }, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to start run: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to start run', { status: 500, headers, requestId });
	}
};
