import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { getEvalLimits, saveEvalLimits } from '$lib/server/services/evaluation';
import {
	DEFAULT_EVAL_LIMITS,
	parseEvalLimits,
	resolveEvalLimits
} from '$lib/utils/evaluationLimit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const limits = await getEvalLimits(locals.user!.id);
		return apiOk(
			{ limits, defaults: DEFAULT_EVAL_LIMITS },
			{ headers: { 'x-request-id': requestId }, requestId }
		);
	} catch (e) {
		console.error(`[${requestId}] Failed to get evaluation limits:`, e);
		return apiFail('INTERNAL', 'Failed to fetch evaluation limits', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};

export const PUT: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	try {
		const saved = parseEvalLimits(await request.json().catch(() => null));
		if (!saved) {
			return apiFail(
				'BAD_REQUEST',
				'Limits must be whole numbers of at least 8,000 tokens, and at most 32,000 for local judges',
				{ status: 400, headers: { 'x-request-id': requestId }, requestId }
			);
		}

		await saveEvalLimits(locals.user!.id, saved);
		return apiOk(
			{ limits: resolveEvalLimits(saved), defaults: DEFAULT_EVAL_LIMITS },
			{ headers: { 'x-request-id': requestId }, requestId }
		);
	} catch (e) {
		console.error(`[${requestId}] Failed to save evaluation limits:`, e);
		return apiFail('INTERNAL', 'Failed to save evaluation limits', {
			status: 500,
			headers: { 'x-request-id': requestId },
			requestId
		});
	}
};
