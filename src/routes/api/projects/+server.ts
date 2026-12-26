import { apiFail, apiOk, getRequestId } from '$lib/server/utils/api';
import { createProject } from '$lib/server/services/project';
import { parseProjectName } from '$lib/utils/project';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const requestId = getRequestId({ request });
	const headers = { 'x-request-id': requestId };
	try {
		const body = await request.json().catch(() => null);
		const parsed = parseProjectName(body?.name);
		if (!parsed.ok) {
			return apiFail('BAD_REQUEST', parsed.message, { status: 400, headers, requestId });
		}

		const project = await createProject(locals.user!.id, parsed.name);
		if (!project) {
			return apiFail('CONFLICT', 'You already have a project with this name.', {
				status: 409,
				headers,
				requestId
			});
		}
		return apiOk(project, { status: 201, headers, requestId });
	} catch (error) {
		console.error(`[${requestId}] Failed to create project:`, error);
		return apiFail('INTERNAL', 'Failed to create project', { status: 500, headers, requestId });
	}
};
