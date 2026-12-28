import { listDatasets } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const projectId = url.searchParams.get('projectId');
		if (!projectId) {
			return apiFail('BAD_REQUEST', 'Missing projectId', { status: 400, headers, requestId });
		}
		const datasets = await listDatasets(projectId, locals.user!.id);
		if (!datasets) {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		return apiOk(datasets, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to list datasets: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load datasets', { status: 500, headers, requestId });
	}
};
