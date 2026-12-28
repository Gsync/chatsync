import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { stopRun } from '$lib/server/services/run/runner';
import { getRun } from '$lib/server/services/run/store';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { RUN_MISSING } from '$lib/utils/run';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const userId = locals.user!.id;
		await stopRun(params.id, userId);
		const run = await getRun(params.id, userId);
		if (!run) {
			return apiFail('NOT_FOUND', RUN_MISSING, { status: 404, headers, requestId });
		}
		return apiOk(run, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to stop run: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to stop run', { status: 500, headers, requestId });
	}
};
