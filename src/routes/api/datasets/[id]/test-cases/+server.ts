import { listTestCases } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { DATASET_MISSING } from '$lib/utils/dataset';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const testCases = await listTestCases(params.id, locals.user!.id);
		if (!testCases) {
			return apiFail('NOT_FOUND', DATASET_MISSING, { status: 404, headers, requestId });
		}
		return apiOk(testCases, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to list test cases: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load test cases', { status: 500, headers, requestId });
	}
};
