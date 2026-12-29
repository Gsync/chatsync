import { beforeEach, expect, it, vi } from 'vitest';
import { DATASET_MISSING } from '$lib/utils/dataset';
import { POST } from './+server';

const { startRun } = vi.hoisted(() => ({ startRun: vi.fn() }));
vi.mock('$lib/server/services/run/runner', () => ({ startRun }));
vi.mock('$lib/server/services/run/store', () => ({ listRuns: vi.fn() }));

const UPDATED_AT = '2026-12-01T10:00:00.000Z';
const REQUEST = {
	datasetId: 'd1',
	prompt: { id: 'p1', updatedAt: UPDATED_AT },
	modelId: 'ollama:first',
	modelName: 'First',
	temperature: null,
	testCases: [{ id: 't1', updatedAt: UPDATED_AT }]
};
const CHANGES = { prompt: 'changed', changedIds: [], deletedIds: ['t1'] };
const ACTIVE_RUN = { id: 'r0', projectId: 'p2', projectName: 'Other' };

function post(body: object = {}) {
	const request = new Request('http://localhost/api/runs', {
		method: 'POST',
		body: JSON.stringify({ ...REQUEST, ...body })
	});
	return POST({ request, locals: { user: { id: 'u1' } } } as never);
}

beforeEach(() => {
	vi.resetAllMocks();
});

it.each([
	[{ status: 'dataset_not_found' }, 404, DATASET_MISSING, undefined],
	[{ status: 'invalid', message: 'Add a value.' }, 400, 'Add a value.', undefined],
	[
		{ status: 'changed', changes: CHANGES },
		409,
		'Something changed since this dialog was opened.',
		{ reason: 'changed', changes: CHANGES }
	],
	[
		{ status: 'active', activeRun: ACTIVE_RUN },
		409,
		'Another run is active.',
		{ reason: 'active', activeRun: ACTIVE_RUN }
	]
])('answers the refusal %j with %i', async (refusal, code, message, details) => {
	startRun.mockResolvedValue(refusal);
	const response = await post();
	const { error } = await response.json();

	expect(response.status).toBe(code);
	expect(error.message).toBe(message);
	expect(error.details).toEqual(details);
});

it('refuses an invalid request before starting', async () => {
	const response = await post({ testCases: [] });

	expect(response.status).toBe(400);
	expect((await response.json()).error.message).toBe('Choose at least one test case.');
	expect(startRun).not.toHaveBeenCalled();
});

it('takes no texts from the browser', async () => {
	startRun.mockResolvedValue({ status: 'started', id: 'r1' });
	const response = await post({ systemPrompt: 'x', userMessage: '{{a}}', variableValues: {} });

	expect(response.status).toBe(201);
	expect((await response.json()).data).toEqual({ id: 'r1' });
	expect(startRun).toHaveBeenCalledWith({ userId: 'u1', request: REQUEST });
});
