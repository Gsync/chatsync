import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from './+server';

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

const defaults = { local: 16_000, cloud: 100_000 };

function event(body?: unknown) {
	const request = new Request('http://localhost/api/settings/eval-limits', {
		method: body === undefined ? 'GET' : 'PUT',
		headers: { 'x-request-id': 'test-id' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	return { request, locals: { user: { id: 'u' } } } as never;
}

function expectSaved(evalLimitLocal: number | null, evalLimitCloud: number | null) {
	const set = { evalLimitLocal, evalLimitCloud };
	expect(mocks.values).toHaveBeenCalledExactlyOnceWith({ userId: 'u', ...set });
	expect(mocks.onConflictDoUpdate.mock.lastCall![0].set).toEqual(set);
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.values.mockReturnValue({ onConflictDoUpdate: mocks.onConflictDoUpdate });
});

describe('GET', () => {
	it.each([
		['no preferences', undefined],
		['no saved limits', { evalLimitLocal: null, evalLimitCloud: null }]
	])('returns the defaults for %s', async (_, prefs) => {
		mocks.findFirst.mockResolvedValue(prefs);
		const response = await GET(event());
		expect((await response.json()).data).toEqual({ limits: defaults, defaults });
	});

	it('returns a saved limit next to a default one', async () => {
		mocks.findFirst.mockResolvedValue({ evalLimitLocal: 24_000, evalLimitCloud: null });
		const response = await GET(event());
		expect((await response.json()).data).toEqual({
			limits: { local: 24_000, cloud: 100_000 },
			defaults
		});
	});
});

describe('PUT', () => {
	it('saves a custom limit and leaves the other on its default', async () => {
		const response = await PUT(event({ local: 24_000, cloud: null }));
		expect(response.status).toBe(200);
		expect((await response.json()).data).toEqual({
			limits: { local: 24_000, cloud: 100_000 },
			defaults
		});
		expectSaved(24_000, null);
	});

	it('accepts the minimum, and stores a limit equal to its default as not set', async () => {
		const response = await PUT(event({ local: 16_000, cloud: 8_000 }));
		expect(response.status).toBe(200);
		expectSaved(null, 8_000);
	});

	it.each([
		['below the minimum', { local: 7_999, cloud: null }],
		['a local limit above the maximum', { local: 32_001, cloud: null }],
		['a fraction', { local: 8_000.5, cloud: null }],
		['text', { local: '16000', cloud: null }],
		['a negative number', { local: null, cloud: -16_000 }],
		['more than the column holds', { local: null, cloud: 2_147_483_648 }],
		['a missing key', { local: 16_000 }],
		['no object', null]
	])('rejects %s', async (_, body) => {
		const response = await PUT(event(body));
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			ok: false,
			error: {
				code: 'BAD_REQUEST',
				message:
					'Limits must be whole numbers of at least 8,000 tokens, and at most 32,000 for local judges',
				requestId: 'test-id'
			}
		});
		expect(mocks.values).not.toHaveBeenCalled();
	});
});
