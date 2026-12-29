import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { getRunOptions } from '$lib/server/services/run/store';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { DATASET_MISSING } from '$lib/utils/dataset';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const options = await getRunOptions(params.id, locals.user!.id);
		if (!options) {
			return apiFail('NOT_FOUND', DATASET_MISSING, { status: 404, headers, requestId });
		}
		return apiOk(options, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to get run options: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load run options', { status: 500, headers, requestId });
	}
};
