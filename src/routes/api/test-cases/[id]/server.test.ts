import { beforeEach, expect, it, vi } from 'vitest';
import { PATCH } from './+server';

const { updateTestCase } = vi.hoisted(() => ({ updateTestCase: vi.fn() }));
vi.mock('$lib/server/services/dataset', () => ({ updateTestCase }));

const EDIT = { updatedAt: '2026-12-01T10:00:00.000Z', name: 'Career gap', note: '' };
const INPUTS = { plainText: 'Hi', template: null, variableValues: {} };

function patch(body: object = {}) {
	const request = new Request('http://localhost/api/test-cases/t1', {
		method: 'PATCH',
		body: JSON.stringify({ ...EDIT, ...body })
	});
	return PATCH({ request, params: { id: 't1' }, locals: { user: { id: 'u1' } } } as never);
}

beforeEach(() => {
	vi.resetAllMocks();
});

it.each([
	['a reply', { reply: [] }],
	['an original exchange', { originalExchange: {} }],
	['a reply among the inputs', { inputs: { ...INPUTS, reply: [] } }]
])('refuses %s from the browser', async (_, body) => {
	expect((await patch(body)).status).toBe(400);
	expect(updateTestCase).not.toHaveBeenCalled();
});

it('says that the test case was changed in the meantime', async () => {
	updateTestCase.mockResolvedValue({ status: 'changed' });
	const response = await patch({ inputs: INPUTS });

	expect(response.status).toBe(409);
	expect((await response.json()).error.details).toEqual({ reason: 'changed' });
});
