import { createTestCase, listTestCases } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import {
	DATASET_MISSING,
	findUnknownField,
	INPUT_FIELDS,
	parseNewTestCase,
	TEST_CASE_NAME_TAKEN
} from '$lib/utils/dataset';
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

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const unknownField =
			findUnknownField(body, ['name', 'note', 'inputs']) ??
			findUnknownField(body?.inputs, INPUT_FIELDS);
		if (unknownField) {
			const message = `Unknown field: ${unknownField}`;
			return apiFail('BAD_REQUEST', message, { status: 400, headers, requestId });
		}
		const parsed = parseNewTestCase(body ?? {});
		if (!parsed.ok) {
			const [[field, message]] = Object.entries(parsed.errors);
			return apiFail('BAD_REQUEST', message, {
				status: 400,
				headers,
				requestId,
				details: { field }
			});
		}

		const result = await createTestCase({
			userId: locals.user!.id,
			datasetId: params.id,
			values: parsed.values
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', DATASET_MISSING, { status: 404, headers, requestId });
		}
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', TEST_CASE_NAME_TAKEN, {
				status: 409,
				headers,
				requestId,
				details: { field: 'name' }
			});
		}
		return apiOk(result.saved, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to create test case: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to save test case', { status: 500, headers, requestId });
	}
};
