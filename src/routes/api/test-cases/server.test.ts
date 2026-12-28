import { beforeEach, expect, it, vi } from 'vitest';
import { DATASET_MISSING, DATASET_NAME_TAKEN, TEST_CASE_NAME_TAKEN } from '$lib/utils/dataset';
import { POST } from './+server';

const { saveTestCase } = vi.hoisted(() => ({ saveTestCase: vi.fn() }));
vi.mock('$lib/server/services/dataset', () => ({ saveTestCase }));

const REQUEST = {
	messageId: 'm1',
	modelId: 'ollama:first',
	name: 'Career gap',
	note: '',
	dataset: { id: 'd1' }
};

function post(body: object = {}) {
	const request = new Request('http://localhost/api/test-cases', {
		method: 'POST',
		body: JSON.stringify({ ...REQUEST, ...body })
	});
	return POST({ request, locals: { user: { id: 'u1' } } } as never);
}

beforeEach(() => {
	vi.resetAllMocks();
});

it.each([
	['message_not_found', 404, 'This message no longer exists.', undefined],
	[
		'not_allowed',
		400,
		"Only a chat's first message, with variables, can be saved as a test case.",
		undefined
	],
	['no_reply', 400, 'This model has no saved reply to this message.', undefined],
	['dataset_not_found', 404, DATASET_MISSING, 'dataset'],
	['dataset_name_taken', 409, DATASET_NAME_TAKEN, 'dataset'],
	['name_taken', 409, TEST_CASE_NAME_TAKEN, 'name']
])('answers %s with %i and its message', async (status, code, message, field) => {
	saveTestCase.mockResolvedValue({ status });
	const response = await post();
	const { error } = await response.json();

	expect(response.status).toBe(code);
	expect(error.message).toBe(message);
	expect(error.details?.field).toBe(field);
});

it('refuses an invalid request before saving', async () => {
	const response = await post({ name: ' ' });

	expect(response.status).toBe(400);
	expect((await response.json()).error.details).toEqual({ field: 'name' });
	expect(saveTestCase).not.toHaveBeenCalled();
});

it('takes no texts from the browser', async () => {
	saveTestCase.mockResolvedValue({ status: 'saved', saved: {} });
	await post({ variableValues: { a: 'b' }, template: '{{a}}', reply: [] });

	expect(saveTestCase).toHaveBeenCalledWith({ userId: 'u1', request: REQUEST });
});

it('keeps chat text out of the log and the response when a save fails', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	saveTestCase.mockRejectedValue(
		Object.assign(new Error('Failed query: SECRET'), { query: 'SECRET', params: ['SECRET'] })
	);
	const response = await post();

	expect(response.status).toBe(500);
	expect(await response.text()).not.toContain('SECRET');
	expect(log).toHaveBeenCalledOnce();
	expect(log.mock.calls.join()).not.toContain('SECRET');
});
