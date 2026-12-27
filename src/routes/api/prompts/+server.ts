import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { createPrompt, listPrompts } from '$lib/server/services/prompt';
import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { parsePrompt, PROMPT_NAME_TAKEN } from '$lib/utils/prompt';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const projectId = url.searchParams.get('projectId');
		if (!projectId) {
			return apiFail('BAD_REQUEST', 'Missing projectId', { status: 400, headers, requestId });
		}
		const prompts = await listPrompts(projectId, locals.user!.id);
		if (!prompts) {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		return apiOk(prompts, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to list prompts: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to load prompts', { status: 500, headers, requestId });
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		if (!body?.projectId || typeof body.projectId !== 'string') {
			return apiFail('BAD_REQUEST', 'Missing projectId', { status: 400, headers, requestId });
		}
		const parsed = parsePrompt(body);
		if (!parsed.ok) {
			const message = parsed.errors.name ?? parsed.errors.text!;
			return apiFail('BAD_REQUEST', message, { status: 400, headers, requestId });
		}

		const result = await createPrompt({
			projectId: body.projectId,
			userId: locals.user!.id,
			values: parsed.values
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', PROMPT_NAME_TAKEN, { status: 409, headers, requestId });
		}
		return apiOk(result.prompt, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to create prompt: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to save prompt', { status: 500, headers, requestId });
	}
};
