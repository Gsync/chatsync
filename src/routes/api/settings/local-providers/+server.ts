import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';

async function checkEndpoint(url: string, path: string): Promise<boolean> {
	try {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), 3000);
		const res = await fetch(`${url}${path}`, { signal: controller.signal });
		clearTimeout(timeout);
		return res.ok;
	} catch {
		return false;
	}
}

export const GET: RequestHandler = async () => {
	const results: Record<string, { configured: boolean; running: boolean; baseUrl: string | null }> =
		{};

	const ollamaUrl = env.OLLAMA_BASE_URL;
	results.ollama = {
		configured: !!ollamaUrl,
		running: ollamaUrl ? await checkEndpoint(ollamaUrl, '/api/tags') : false,
		baseUrl: ollamaUrl ?? null
	};

	const lmstudioUrl = env.LMSTUDIO_BASE_URL;
	results.lmstudio = {
		configured: !!lmstudioUrl,
		running: lmstudioUrl ? await checkEndpoint(lmstudioUrl, '/v1/models') : false,
		baseUrl: lmstudioUrl ?? null
	};

	return json({ ok: true, data: results });
};
