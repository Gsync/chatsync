import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getUserRubric, saveUserRubric } from '$lib/server/services/evaluation';
import { DEFAULT_RUBRIC } from '$lib/server/services/evaluation/schema';
import type { RubricCriterion } from '$lib/types/database';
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
		if (!body || !Array.isArray(body.rubric)) {
			return apiFail('BAD_REQUEST', 'Missing rubric array', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		const rubric = body.rubric as RubricCriterion[];

		if (rubric.length === 0) {
			return apiFail('BAD_REQUEST', 'Rubric must have at least one criterion', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		if (rubric.length > 8) {
			return apiFail('BAD_REQUEST', 'Rubric cannot exceed 8 criteria', {
				status: 400,
				headers: { 'x-request-id': requestId },
				requestId
			});
		}

		for (const c of rubric) {
			if (!c.name?.trim()) {
				return apiFail('BAD_REQUEST', 'Each criterion must have a non-empty name', {
					status: 400,
					headers: { 'x-request-id': requestId },
					requestId
				});
			}
		}

		await saveUserRubric(locals.user!.id, rubric);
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
		await saveUserRubric(locals.user!.id, [...DEFAULT_RUBRIC]);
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
