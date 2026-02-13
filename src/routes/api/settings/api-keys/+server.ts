import { registry } from '$lib/services/models/registry';
import { listUserApiKeys, upsertApiKey } from '$lib/server/services/apiKeys';
import { apiOk, apiFail, getRequestId } from '$lib/server/utils/api';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, request }) => {
	const requestId = getRequestId({ request });

	const keys = await listUserApiKeys(locals.user!.id);
	return apiOk(keys, { requestId, headers: { 'x-request-id': requestId } });
};

export const POST: RequestHandler = async ({ request, locals, fetch: eventFetch }) => {
	const requestId = getRequestId({ request });

	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') {
		return apiFail('BAD_REQUEST', 'Invalid JSON body', {
			status: 400,
			requestId,
			headers: { 'x-request-id': requestId }
		});
	}

	const { provider, apiKey } = body as { provider: string; apiKey: string };

	if (!provider || !apiKey) {
		return apiFail('BAD_REQUEST', 'Missing provider or apiKey', {
			status: 400,
			requestId,
			headers: { 'x-request-id': requestId }
		});
	}

	const keyBasedProviders = registry.getKeyBasedProviders();
	const providerInstance = keyBasedProviders.find((p) => p.type === provider);

	if (!providerInstance) {
		return apiFail('BAD_REQUEST', `Unknown or non-key-based provider: ${provider}`, {
			status: 400,
			requestId,
			headers: { 'x-request-id': requestId }
		});
	}

	let verified = false;
	try {
		await providerInstance.fetchModels(eventFetch, apiKey);
		verified = true;
	} catch {
		// best-effort verify — save regardless
	}

	const row = await upsertApiKey(locals.user!.id, provider, apiKey);
	return apiOk({ ...row, verified }, { requestId, headers: { 'x-request-id': requestId } });
};
