import { beforeEach, expect, it, vi } from 'vitest';
import type { Prompt } from '$lib/types/database';
import { ApiClientError } from '$lib/utils/apiClient';
import {
	getPrompts,
	getPromptsStatus,
	loadPrompts,
	removePrompt,
	savePrompt
} from './prompts.svelte';

const { listPrompts, createPrompt, updatePrompt, deletePrompt } = vi.hoisted(() => ({
	listPrompts: vi.fn(),
	createPrompt: vi.fn(),
	updatePrompt: vi.fn(),
	deletePrompt: vi.fn()
}));
vi.mock('$lib/services/prompts', () => ({
	listPrompts,
	createPrompt,
	updatePrompt,
	deletePrompt
}));

const VALUES = { name: 'New', systemPrompt: 'Be brief.', userMessage: '' };

function prompt(name: string, projectId = 'p1'): Prompt {
	const date = new Date(0);
	return { ...VALUES, id: name, name, projectId, createdAt: date, updatedAt: date };
}

const names = (): string[] => getPrompts().map(({ name }) => name);
const failed = (status: number) => ({ ok: false, error: new ApiClientError('No', { status }) });

beforeEach(async () => {
	vi.resetAllMocks();
	listPrompts.mockResolvedValue({ ok: true, data: [prompt('b'), prompt('A')] });
	await loadPrompts('p1');
});

it('lists prompts alphabetically, and keeps the order after a change', async () => {
	expect(names()).toEqual(['A', 'b']);
	createPrompt.mockResolvedValue({ ok: true, data: prompt('Ab') });
	await savePrompt({ projectId: 'p1', target: null, values: VALUES });
	expect(names()).toEqual(['A', 'Ab', 'b']);
	updatePrompt.mockResolvedValue({ ok: true, data: { ...prompt('A'), name: 'z' } });
	await savePrompt({ projectId: 'p1', target: prompt('A'), values: VALUES });
	expect(names()).toEqual(['Ab', 'b', 'z']);
});

it('ignores a list that arrives after another project opens', async () => {
	const late = Promise.withResolvers<unknown>();
	listPrompts.mockReturnValueOnce(late.promise);
	const earlier = loadPrompts('p1');
	listPrompts.mockResolvedValueOnce({ ok: true, data: [prompt('other', 'p2')] });
	await loadPrompts('p2');
	late.resolve({ ok: true, data: [prompt('A')] });
	await earlier;
	expect(names()).toEqual(['other']);
});

it('ignores a save that finishes after another project opens', async () => {
	const late = Promise.withResolvers<unknown>();
	createPrompt.mockReturnValueOnce(late.promise);
	const save = savePrompt({ projectId: 'p1', target: null, values: VALUES });
	listPrompts.mockResolvedValueOnce({ ok: true, data: [] });
	await loadPrompts('p2');
	late.resolve({ ok: true, data: prompt('New') });
	await save;
	expect(names()).toEqual([]);
});

it('says when the list failed, and loads it again after a save', async () => {
	listPrompts.mockResolvedValueOnce(failed(500));
	await loadPrompts('p2');
	expect(getPromptsStatus()).toBe('failed');
	expect(names()).toEqual([]);

	listPrompts.mockResolvedValueOnce({ ok: true, data: [prompt('Old', 'p2'), prompt('New', 'p2')] });
	createPrompt.mockResolvedValue({ ok: true, data: prompt('New', 'p2') });
	await savePrompt({ projectId: 'p2', target: null, values: VALUES });
	await vi.waitFor(() => expect(names()).toEqual(['New', 'Old']));
});

it('drops a prompt that was already deleted elsewhere', async () => {
	updatePrompt.mockResolvedValue(failed(404));
	expect((await savePrompt({ projectId: 'p1', target: prompt('A'), values: VALUES })).ok).toBe(
		false
	);
	deletePrompt.mockResolvedValue(failed(404));
	expect((await removePrompt(prompt('b'))).ok).toBe(true);
	expect(names()).toEqual([]);
});

it('keeps a prompt when deleting it fails', async () => {
	deletePrompt.mockResolvedValue(failed(500));
	expect((await removePrompt(prompt('b'))).ok).toBe(false);
	expect(names()).toEqual(['A', 'b']);
});
