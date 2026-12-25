import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getLmStudioContext, getOllamaMaxContext } from './contextSize';

vi.mock('$env/dynamic/private', () => ({
	env: { OLLAMA_BASE_URL: 'http://ollama.test', LMSTUDIO_BASE_URL: 'http://lmstudio.test' }
}));

const fetchMock = vi.fn<typeof fetch>();

function maxContext(): Promise<number | null> {
	return getOllamaMaxContext('gemma3:4b', new AbortController().signal);
}

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
});

it("reads the model's own maximum", async () => {
	fetchMock.mockResolvedValue(
		Response.json({
			model_info: { 'general.architecture': 'gemma3', 'gemma3.context_length': 131_072 }
		})
	);
	expect(await maxContext()).toBe(131_072);
	const [url, init] = fetchMock.mock.lastCall!;
	expect(url).toBe('http://ollama.test/api/show');
	expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ model: 'gemma3:4b' }) });
});

it('returns null when the size is missing', async () => {
	fetchMock.mockResolvedValue(Response.json({ model_info: { 'general.architecture': 'gemma3' } }));
	expect(await maxContext()).toBeNull();
});

it('returns null for an unknown model', async () => {
	fetchMock.mockResolvedValue(Response.json({ error: 'model not found' }, { status: 404 }));
	expect(await maxContext()).toBeNull();
});

it("returns null when Ollama can't be reached", async () => {
	fetchMock.mockRejectedValue(new TypeError('fetch failed'));
	expect(await maxContext()).toBeNull();
});

it('gives up after 3 seconds', async () => {
	const deadline = new AbortController();
	const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
	fetchMock.mockImplementation(
		(_, init) =>
			new Promise((_, reject) => {
				init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
			})
	);
	const pending = maxContext();
	deadline.abort(new DOMException('Timed out', 'TimeoutError'));
	expect(await pending).toBeNull();
	expect(timeout).toHaveBeenCalledWith(3_000);
	timeout.mockRestore();
});

describe('LM Studio', () => {
	function loadedContext(modelName: string): Promise<number | null> {
		return getLmStudioContext(modelName, new AbortController().signal);
	}

	function instance(id: string, context_length: number) {
		return { id, config: { context_length } };
	}

	function lists(...models: { key: string; loaded_instances: unknown[] }[]): void {
		fetchMock.mockImplementation(async () => Response.json({ models }));
	}

	it('reads the context of the loaded instance with that id', async () => {
		lists(
			{ key: 'google/gemma-3', loaded_instances: [instance('google/gemma-3', 4_096)] },
			{
				key: 'qwen/qwen3',
				loaded_instances: [instance('qwen/qwen3', 8_192), instance('qwen/qwen3:2', 16_384)]
			}
		);
		expect(await loadedContext('qwen/qwen3:2')).toBe(16_384);
		expect(await loadedContext('qwen/qwen3')).toBe(8_192);
		expect(fetchMock.mock.lastCall![0]).toBe('http://lmstudio.test/api/v1/models');
	});

	it('matches the model key when one instance is loaded', async () => {
		lists({ key: 'qwen/qwen3', loaded_instances: [instance('my-judge', 8_192)] });
		expect(await loadedContext('qwen/qwen3')).toBe(8_192);
	});

	it('does not guess between several instances of a model', async () => {
		lists({
			key: 'qwen/qwen3',
			loaded_instances: [instance('small', 4_096), instance('large', 32_768)]
		});
		expect(await loadedContext('qwen/qwen3')).toBeNull();
	});

	it('returns null for a model that is not loaded', async () => {
		lists({ key: 'qwen/qwen3', loaded_instances: [] });
		expect(await loadedContext('qwen/qwen3')).toBeNull();
	});

	it('returns null when no model matches', async () => {
		lists({ key: 'google/gemma-3', loaded_instances: [instance('google/gemma-3', 4_096)] });
		expect(await loadedContext('gemma-3')).toBeNull();
	});

	it('returns null for a version without this endpoint', async () => {
		fetchMock.mockResolvedValue(Response.json({ error: 'Unexpected endpoint' }, { status: 404 }));
		expect(await loadedContext('qwen/qwen3')).toBeNull();
	});

	it('returns null when an old version answers 200 with an error', async () => {
		fetchMock.mockResolvedValue(Response.json({ error: 'Unexpected endpoint' }));
		expect(await loadedContext('qwen/qwen3')).toBeNull();
	});

	it("returns null when LM Studio can't be reached", async () => {
		fetchMock.mockRejectedValue(new TypeError('fetch failed'));
		expect(await loadedContext('qwen/qwen3')).toBeNull();
	});
});
