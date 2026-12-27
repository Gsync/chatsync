import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { deletePrompt, updatePrompt } from '$lib/server/services/prompt';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { parsePrompt, PROMPT_NAME_TAKEN } from '$lib/utils/prompt';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const parsed = parsePrompt(body ?? {});
		if (!parsed.ok) {
			const message = parsed.errors.name ?? parsed.errors.text!;
			return apiFail('BAD_REQUEST', message, { status: 400, headers, requestId });
		}

		const result = await updatePrompt({
			id: params.id,
			userId: locals.user!.id,
			values: parsed.values
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', 'Prompt not found', { status: 404, headers, requestId });
		}
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', PROMPT_NAME_TAKEN, { status: 409, headers, requestId });
		}
		return apiOk(result.prompt, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to update prompt: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to save prompt', { status: 500, headers, requestId });
	}
};

export const DELETE: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		if (!(await deletePrompt(params.id, locals.user!.id))) {
			return apiFail('NOT_FOUND', 'Prompt not found', { status: 404, headers, requestId });
		}
		return new Response(null, { status: 204, headers });
	} catch (error) {
		console.error(`[${requestId}] Failed to delete prompt: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to delete prompt', { status: 500, headers, requestId });
	}
};
