import { OLLAMA_BASE_URL, DEEPSEEK_API_KEY } from '$env/static/private';
import { streamText } from 'ai';
import { createOllama } from 'ai-sdk-ollama';
import { createDeepSeek } from '@ai-sdk/deepseek';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const { modelId, messages } = await request.json();

	if (!modelId || !messages) {
		return new Response('Missing modelId or messages', { status: 400 });
	}

	const [provider, modelName] = modelId.split(':');

	let model;
	if (provider === 'ollama') {
		if (!OLLAMA_BASE_URL) {
			return new Response('Ollama not configured', { status: 500 });
		}
		const ollama = createOllama({ baseURL: OLLAMA_BASE_URL });
		model = ollama(modelName);
	} else if (provider === 'deepseek') {
		if (!DEEPSEEK_API_KEY) {
			return new Response('DeepSeek not configured', { status: 500 });
		}
		const deepseek = createDeepSeek({ apiKey: DEEPSEEK_API_KEY });
		model = deepseek(modelName);
	} else {
		return new Response(`Unknown provider: ${provider}`, { status: 400 });
	}

	const result = streamText({
		model,
		system: 'You are a helpful assistant. Always respond in English.',
		messages: messages.map((m: { role: string; content: string }) => ({
			role: m.role as 'user' | 'assistant',
			content: m.content
		}))
	});

	return result.toTextStreamResponse();
};
