import { deleteDataset, renameDataset } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { DATASET_MISSING, DATASET_NAME_TAKEN, parseDatasetName } from '$lib/utils/dataset';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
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

		const result = await renameDataset({
			id: params.id,
			userId: locals.user!.id,
			name: parsed.name
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', DATASET_MISSING, { status: 404, headers, requestId });
		}
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', DATASET_NAME_TAKEN, {
				status: 409,
				headers,
				requestId,
				details
			});
		}
		return apiOk(result.dataset, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to rename dataset: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to rename dataset', { status: 500, headers, requestId });
	}
};

export const DELETE: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		if (!(await deleteDataset(params.id, locals.user!.id))) {
			return apiFail('NOT_FOUND', DATASET_MISSING, { status: 404, headers, requestId });
		}
		return new Response(null, { status: 204, headers });
	} catch (error) {
		console.error(`[${requestId}] Failed to delete dataset: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to delete dataset', { status: 500, headers, requestId });
	}
};
