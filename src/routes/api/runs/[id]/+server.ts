import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { deleteRun, getRun } from '$lib/server/services/run/store';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { RUN_MISSING } from '$lib/utils/run';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const run = await getRun(params.id, locals.user!.id);
		if (!run) {
			return apiFail('NOT_FOUND', RUN_MISSING, { status: 404, headers, requestId });
		}
		return apiOk(run, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to get run: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load run', { status: 500, headers, requestId });
	}
};

export const DELETE: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const result = await deleteRun(params.id, locals.user!.id);
		if (result === 'not_found') {
			return apiFail('NOT_FOUND', RUN_MISSING, { status: 404, headers, requestId });
		}
		if (result === 'active') {
			return apiFail('CONFLICT', 'Stop this run before deleting it.', {
				status: 409,
				headers,
				requestId
			});
		}
		return new Response(null, { status: 204, headers });
	} catch (error) {
		console.error(`[${requestId}] Failed to delete run: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to delete run', { status: 500, headers, requestId });
	}
};
