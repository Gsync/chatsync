import { createDataset, listDatasets } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { DATASET_NAME_TAKEN, parseDatasetName } from '$lib/utils/dataset';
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

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	const details = { field: 'name' };
	try {
		const body = await request.json().catch(() => null);
		const parsed = parseDatasetName(body?.name);
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, {
				status: 400,
				headers,
				requestId,
				details
			});
		}

		const result = await createDataset({
			projectId: String(body?.projectId),
			userId: locals.user!.id,
			name: parsed.name
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', DATASET_NAME_TAKEN, {
				status: 409,
				headers,
				requestId,
				details
			});
		}
		return apiOk(result.dataset, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to create dataset: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to create dataset', { status: 500, headers, requestId });
	}
};
