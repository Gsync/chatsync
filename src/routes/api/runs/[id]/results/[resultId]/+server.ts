import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { getResult } from '$lib/server/services/run/store';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { RUN_MISSING } from '$lib/utils/run';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const result = await getResult({
			runId: params.id,
			resultId: params.resultId,
			userId: locals.user!.id
		});
		if (!result) {
			return apiFail('NOT_FOUND', RUN_MISSING, { status: 404, headers, requestId });
		}
		return apiOk(result, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to get run result: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load result', { status: 500, headers, requestId });
	}
};
