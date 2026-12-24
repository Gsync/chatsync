import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, PUT } from './+server';

const mocks = vi.hoisted(() => ({
	findFirst: vi.fn(),
	values: vi.fn(),
	onConflictDoUpdate: vi.fn()
}));

vi.mock('$lib/server/db', () => ({
	db: {
		query: { userPreferences: { findFirst: mocks.findFirst } },
		insert: () => ({ values: mocks.values })
	}
}));

const OLD_DEFAULTS = [
	{ name: 'Correctness', description: 'Factual and logical accuracy.' },
	{ name: 'Relevance', description: 'Addresses what was actually asked.' },
	{ name: 'Completeness', description: 'Covers the necessary scope.' },
	{ name: 'Clarity', description: 'Well-structured and understandable.' },
	{ name: 'Conciseness', description: 'No unnecessary padding.' }
];

const NEW_DEFAULTS = [
	{ name: 'Correctness', weight: 2, mustPass: true },
	{ name: 'Instruction following', weight: 1, mustPass: false },
	{ name: 'Completeness', weight: 1, mustPass: false },
	{ name: 'Clarity', weight: 1, mustPass: false },
	{ name: 'Conciseness', weight: 1, mustPass: false }
];

function event(rubric?: unknown) {
	const request = new Request('http://localhost/api/settings/eval-rubric', {
		method: rubric === undefined ? 'GET' : 'PUT',
		headers: { 'x-request-id': 'test-id' },
		body: rubric === undefined ? undefined : JSON.stringify({ rubric })
	});
	return { request, locals: { user: { id: 'u' } } } as never;
}

function expectSaved(evalRubric: unknown) {
	expect(mocks.values).toHaveBeenCalledExactlyOnceWith({ userId: 'u', evalRubric });
	expect(mocks.onConflictDoUpdate.mock.lastCall![0].set).toEqual({ evalRubric });
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.values.mockReturnValue({ onConflictDoUpdate: mocks.onConflictDoUpdate });
});

describe('GET', () => {
	it.each([
		['no preferences', undefined],
		['a cleared rubric', { evalRubric: null }],
		['a saved copy of the old defaults', { evalRubric: OLD_DEFAULTS }]
	])('returns the current defaults for %s', async (_, prefs) => {
		mocks.findFirst.mockResolvedValue(prefs);
		const response = await GET(event());
		const { data } = await response.json();
		expect(data).toHaveLength(5);
		expect(data).toMatchObject(NEW_DEFAULTS);
	});

	it('returns explicit weights for an older custom rubric', async () => {
		mocks.findFirst.mockResolvedValue({ evalRubric: [{ name: 'Tone', description: 'Friendly.' }] });
		const response = await GET(event());
		expect((await response.json()).data).toEqual([
			{ name: 'Tone', description: 'Friendly.', weight: 1, mustPass: false }
		]);
	});
});

describe('PUT', () => {
	it.each([
		['Missing rubric array', 'Tone'],
		['Rubric must have at least one criterion', []],
		['Each weight must be 1, 2 or 3', [{ name: 'Tone', description: '', weight: 4 }]]
	])('rejects an invalid rubric: %s', async (message, rubric) => {
		const response = await PUT(event(rubric));
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			ok: false,
			error: { code: 'BAD_REQUEST', message, requestId: 'test-id' }
		});
		expect(mocks.values).not.toHaveBeenCalled();
	});

	it('clears the saved rubric when the defaults are saved unchanged', async () => {
		const defaults = (await (await GET(event())).json()).data;
		const response = await PUT(event(defaults));
		expect(response.status).toBe(200);
		expect((await response.json()).data).toEqual(defaults);
		expectSaved(null);
	});

	it('saves a changed rubric with every field', async () => {
		const response = await PUT(event([{ name: ' Tone ', description: 'Friendly.' }]));
		const saved = [{ name: 'Tone', description: 'Friendly.', weight: 1, mustPass: false }];
		expect((await response.json()).data).toEqual(saved);
		expectSaved(saved);
	});
});

describe('DELETE', () => {
	it('clears the saved rubric', async () => {
		const response = await DELETE(event());
		expect(response.status).toBe(204);
		expectSaved(null);
	});
});
