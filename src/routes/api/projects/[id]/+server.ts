import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { summarizeError } from '$lib/server/services/evaluation/errorSummary';
import { deleteProject, renameProject } from '$lib/server/services/project';
import { cancelRunsOf } from '$lib/server/services/run/runner';
import { parseProjectName } from '$lib/utils/project';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const parsed = parseProjectName(body?.name);
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, { status: 400, headers, requestId });
		}

		const result = await renameProject({
			id: params.id,
			userId: locals.user!.id,
			name: parsed.name
		});
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		if (result.status === 'name_taken') {
			return apiFail('CONFLICT', 'You already have a project with this name.', {
				status: 409,
				headers,
				requestId
			});
		}
		return apiOk(result.project, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to rename project: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to rename project', { status: 500, headers, requestId });
	}
};

export const DELETE: RequestHandler = async ({ params, request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const result = await deleteProject(params.id, locals.user!.id);
		if (result.status === 'not_found') {
			return apiFail('NOT_FOUND', 'Project not found', { status: 404, headers, requestId });
		}
		if (result.status === 'only_project') {
			return apiFail('CONFLICT', 'You need at least one project.', {
				status: 409,
				headers,
				requestId
			});
		}
		cancelRunsOf(params.id);
		return apiOk({ nextProjectId: result.nextProjectId }, { headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to delete project: ${summarizeError(error)}`);
		return apiFail('INTERNAL', 'Failed to delete project', { status: 500, headers, requestId });
	}
};
