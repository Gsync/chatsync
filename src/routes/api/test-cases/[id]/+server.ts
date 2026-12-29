import { deleteTestCase, getTestCase, updateTestCase } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import {
	findUnknownField,
	INPUT_FIELDS,
	parseTestCaseEdit,
	TEST_CASE_CHANGED,
	TEST_CASE_MISSING,
	TEST_CASE_NAME_TAKEN
} from '$lib/utils/dataset';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const testCase = await getTestCase(params.id, locals.user!.id);
		if (!testCase) {
			return apiFail('NOT_FOUND', TEST_CASE_MISSING, { status: 404, headers, requestId });
		}
		return apiOk(testCase, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to get test case: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load test case', { status: 500, headers, requestId });
	}
};

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const unknownField =
			findUnknownField(body, ['updatedAt', 'name', 'note', 'inputs']) ??
			findUnknownField(body?.inputs, INPUT_FIELDS);
		if (unknownField) {
			const message = `Unknown field: ${unknownField}`;
			return apiFail('BAD_REQUEST', message, { status: 400, headers, requestId });
		}
		const parsed = parseTestCaseEdit(body ?? {});
		if (!parsed.ok) {
			const [[field, message]] = Object.entries(parsed.errors);
			return apiFail('BAD_REQUEST', message, {
				status: 400,
				headers,
				requestId,
				details: { field }
			});
		}

		const result = await updateTestCase({
			id: params.id,
			userId: locals.user!.id,
			edit: parsed.edit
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
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', TEST_CASE_NAME_TAKEN, {
				status: 409,
				headers,
				requestId,
				details: { field: 'name' }
			});
		}
		return apiOk(result.testCase, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to update test case: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to save test case', { status: 500, headers, requestId });
	}
};

export const DELETE: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		if (!(await deleteTestCase(params.id, locals.user!.id))) {
			return apiFail('NOT_FOUND', TEST_CASE_MISSING, { status: 404, headers, requestId });
		}
		return new Response(null, { status: 204, headers });
	} catch (error) {
		console.error(`[${requestId}] Failed to delete test case: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to delete test case', { status: 500, headers, requestId });
	}
};
