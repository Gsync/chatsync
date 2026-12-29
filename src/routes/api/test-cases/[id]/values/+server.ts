import { saveTestCaseValues } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { findUnknownField, TEST_CASE_CHANGED, TEST_CASE_MISSING } from '$lib/utils/dataset';
import { parseAdditions } from '$lib/utils/testCaseInputs';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const unknownField = findUnknownField(body, ['updatedAt', 'values']);
		if (unknownField) {
			const message = `Unknown field: ${unknownField}`;
			return apiFail('BAD_REQUEST', message, { status: 400, headers, requestId });
		}
		const values = parseAdditions(body?.values);
		if (!values) {
			return apiFail('BAD_REQUEST', 'Invalid values', { status: 400, headers, requestId });
		}

		const result = await saveTestCaseValues({
			id: params.id,
			userId: locals.user!.id,
			updatedAt: String(body.updatedAt),
			values
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', TEST_CASE_MISSING, { status: 404, headers, requestId });
		}
		if (result.status === 'changed') {
			return apiFail('CONFLICT', TEST_CASE_CHANGED, {
				status: 409,
				headers,
				requestId,
				details: { reason: 'changed' }
			});
		}
		if (result.status === 'invalid') {
			return apiFail('BAD_REQUEST', result.message, { status: 400, headers, requestId });
		}
		return apiOk(result.testCase, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to save values: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to save values', { status: 500, headers, requestId });
	}
};
