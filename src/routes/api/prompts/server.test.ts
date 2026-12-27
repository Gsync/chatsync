import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from './+server';
import { DELETE, PATCH } from './[id]/+server';

const { listPrompts, createPrompt, updatePrompt, deletePrompt } = vi.hoisted(() => ({
	listPrompts: vi.fn(),
	createPrompt: vi.fn(),
	updatePrompt: vi.fn(),
	deletePrompt: vi.fn()
}));
vi.mock('$lib/server/services/prompt', () => ({
	listPrompts,
	createPrompt,
	updatePrompt,
	deletePrompt
}));

const VALUES = { name: 'Tutor', systemPrompt: 'SECRET', userMessage: '' };
const PROMPT = { id: 'x1', projectId: 'p1', ...VALUES };

function event(method: string, body?: unknown, search = ''): never {
	const url = new URL(`http://localhost/api/prompts${search}`);
	const request = new Request(url, { method, body: JSON.stringify(body) });
	return { request, url, params: { id: 'x1' }, locals: { user: { id: 'u1' } } } as never;
}

const create = (body: object = {}) => POST(event('POST', { projectId: 'p1', ...VALUES, ...body }));
const update = (body: object = {}) => PATCH(event('PATCH', { ...VALUES, ...body }));

beforeEach(() => {
	vi.resetAllMocks();
});

describe('listing', () => {
	it("returns the project's prompts", async () => {
		listPrompts.mockResolvedValue([PROMPT]);
		const response = await GET(event('GET', undefined, '?projectId=p1'));
		expect((await response.json()).data).toEqual([PROMPT]);
		expect(listPrompts).toHaveBeenCalledWith('p1', 'u1');
	});

	it('needs a project that belongs to the user', async () => {
		listPrompts.mockResolvedValue(null);
		expect((await GET(event('GET'))).status).toBe(400);
		expect((await GET(event('GET', undefined, '?projectId=p2'))).status).toBe(404);
	});
});

describe('saving', () => {
	it('creates and updates with the cleaned values', async () => {
		createPrompt.mockResolvedValue({ status: 'saved', prompt: PROMPT });
		updatePrompt.mockResolvedValue({ status: 'saved', prompt: PROMPT });

		expect((await create({ name: ' Tutor ' })).status).toBe(201);
		expect((await update({ userMessage: ' \n' })).status).toBe(200);
		expect(createPrompt).toHaveBeenCalledWith({ projectId: 'p1', userId: 'u1', values: VALUES });
		expect(updatePrompt).toHaveBeenCalledWith({ id: 'x1', userId: 'u1', values: VALUES });
	});

	it.each([
		['not_found', 404],
		['name_taken', 409]
	])('answers %s with %i', async (status, code) => {
		createPrompt.mockResolvedValue({ status });
		updatePrompt.mockResolvedValue({ status });
		expect((await create()).status).toBe(code);
		expect((await update()).status).toBe(code);
	});

	it('refuses invalid prompts before saving', async () => {
		expect((await create({ projectId: undefined })).status).toBe(400);
		expect((await create({ name: '' })).status).toBe(400);
		expect((await update({ systemPrompt: '' })).status).toBe(400);
		expect(createPrompt).not.toHaveBeenCalled();
		expect(updatePrompt).not.toHaveBeenCalled();
	});

	it('keeps prompt text out of the log when a save fails', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		createPrompt.mockRejectedValue(new Error('params: SECRET'));
		updatePrompt.mockRejectedValue(new Error('params: SECRET'));
		expect((await create()).status).toBe(500);
		expect((await update()).status).toBe(500);
		expect(log).toHaveBeenCalledTimes(2);
		expect(log.mock.calls.join()).not.toContain('SECRET');
	});
});

it.each([
	[true, 204],
	[false, 404]
])('answers a delete that found the prompt (%s) with %i', async (found, code) => {
	deletePrompt.mockResolvedValue(found);
	expect((await DELETE(event('DELETE'))).status).toBe(code);
	expect(deletePrompt).toHaveBeenCalledWith('x1', 'u1');
});
