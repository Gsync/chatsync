import { registry } from '$lib/services/models/registry';
import { deleteApiKey } from '$lib/server/services/apiKeys';
import { apiOk, apiFail, getRequestId } from '$lib/server/utils/api';
import type { RequestHandler } from './$types';

export const DELETE: RequestHandler = async ({ params, locals, request }) => {
	const requestId = getRequestId({ request });
	const { provider } = params;

	const keyBasedProviders = registry.getKeyBasedProviders();
	if (!keyBasedProviders.some((p) => p.type === provider)) {
		return apiFail('BAD_REQUEST', `Unknown or non-key-based provider: ${provider}`, {
			status: 400,
			requestId,
			headers: { 'x-request-id': requestId }
		});
	}

	const deleted = await deleteApiKey(locals.user!.id, provider);
	if (!deleted) {
		return apiFail('NOT_FOUND', 'No key found for this provider', {
			status: 404,
			requestId,
			headers: { 'x-request-id': requestId }
		});
	}

	return apiOk({ deleted: true }, { requestId, headers: { 'x-request-id': requestId } });
};
