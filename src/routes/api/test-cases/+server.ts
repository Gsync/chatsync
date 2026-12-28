import { saveTestCase, type SaveRefusal } from '$lib/server/services/dataset';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import type { ApiErrorCode } from '$lib/types/api';
import {
	DATASET_MISSING,
	DATASET_NAME_TAKEN,
	parseTestCaseRequest,
	TEST_CASE_NAME_TAKEN,
	type TestCaseField
} from '$lib/utils/dataset';
import type { RequestHandler } from './$types';

type Refusal = { status: number; code: ApiErrorCode; message: string; field?: TestCaseField };

const REFUSALS: Record<SaveRefusal, Refusal> = {
	message_not_found: { status: 404, code: 'NOT_FOUND', message: 'This message no longer exists.' },
	not_allowed: {
		status: 400,
		code: 'BAD_REQUEST',
		message: "Only a chat's first message, with variables, can be saved as a test case."
	},
	no_reply: {
		status: 400,
		code: 'BAD_REQUEST',
		message: 'This model has no saved reply to this message.'
	},
	dataset_not_found: {
		status: 404,
		code: 'NOT_FOUND',
		message: DATASET_MISSING,
		field: 'dataset'
	},
	dataset_name_taken: {
		status: 409,
		code: 'CONFLICT',
		message: DATASET_NAME_TAKEN,
		field: 'dataset'
	},
	name_taken: { status: 409, code: 'CONFLICT', message: TEST_CASE_NAME_TAKEN, field: 'name' }
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const parsed = parseTestCaseRequest(body ?? {});
		if (!parsed.ok) {
			const [[field, message]] = Object.entries(parsed.errors);
			return apiFail('BAD_REQUEST', message, {
				status: 400,
				headers,
				requestId,
				details: { field }
			});
		}

		const result = await saveTestCase({ userId: locals.user!.id, request: parsed.request });
		if (result.status !== 'saved') {
			const { status, code, message, field } = REFUSALS[result.status];
			const details = field && { field };
			return apiFail(code, message, { status, headers, requestId, details });
		}
		return apiOk(result.saved, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to save test case: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to save test case', { status: 500, headers, requestId });
	}
};
