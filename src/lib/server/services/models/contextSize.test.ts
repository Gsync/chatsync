import { beforeEach, expect, it, vi } from 'vitest';
import { getOllamaMaxContext } from './contextSize';

vi.mock('$env/dynamic/private', () => ({ env: { OLLAMA_BASE_URL: 'http://ollama.test' } }));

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
