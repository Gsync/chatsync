import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getUserRubric, saveUserRubric } from '$lib/server/services/evaluation';
import { isDefaultRubric, parseRubric } from '$lib/server/services/evaluation/rubric';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const rubric = await getUserRubric(locals.user!.id);
		return apiOk(rubric, { headers: { 'x-request-id': requestId }, requestId });
	} catch (e) {
		console.error(`[${requestId}] Failed to get rubric:`, e);
		return apiFail('INTERNAL', 'Failed to fetch rubric', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};

export const PUT: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const body = await request.json().catch(() => null);
		const parsed = parseRubric(body?.rubric);
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const { rubric } = parsed;
		await saveUserRubric(locals.user!.id, isDefaultRubric(rubric) ? null : rubric);
		return apiOk(rubric, { headers: { 'x-request-id': requestId }, requestId });
	} catch (e) {
		console.error(`[${requestId}] Failed to save rubric:`, e);
		return apiFail('INTERNAL', 'Failed to save rubric', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		await saveUserRubric(locals.user!.id, null);
		return new Response(null, { status: 204, headers: { 'x-request-id': requestId } });
	} catch (e) {
		console.error(`[${requestId}] Failed to reset rubric:`, e);
		return apiFail('INTERNAL', 'Failed to reset rubric', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
