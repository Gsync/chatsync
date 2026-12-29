import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SYSTEM_PROMPT } from '$lib/utils/chatSettings';
import { INPUTS_TOO_LONG } from '$lib/utils/testCaseInputs';
import { createTestCase, saveTestCase, saveTestCaseValues, updateTestCase } from './dataset';

const { answers, written, outcome } = vi.hoisted(() => ({
	answers: [] as (unknown[] | Error)[],
	written: [] as unknown[],
	outcome: { rolledBack: false }
}));

// Each query takes the next prepared answer, whatever methods it chains. An error makes it fail.
vi.mock('$lib/server/db', () => {
	const query = (): unknown =>
		new Proxy(
			{},
			{
				get: (_, method) => {
					if (method === 'then') {
						return (resolve: (rows: unknown) => void, reject: (error: Error) => void) => {
							const answer = answers.shift() ?? [];
							if (answer instanceof Error) reject(answer);
							else resolve(answer);
						};
					}
					return (input: unknown) => {
						if (method === 'values' || method === 'set') written.push(input);
						return query();
					};
				}
			}
		);
	const tx = { select: query, insert: query, update: query };
	return {
		db: {
			select: query,
			transaction: async (run: (tx: unknown) => Promise<unknown>) => {
				try {
					return await run(tx);
				} catch (error) {
					outcome.rolledBack = true;
					throw error;
				}
			}
		}
	};
});

const MESSAGE_ID = '11111111-1111-4111-8111-111111111111';
const DATASET_ID = '22222222-2222-4222-8222-222222222222';
const VALUES = { resume: 'Ten years' };
const TEMPLATE = 'Review {{resume}}';
const CONTENT = [{ type: 'text', text: 'Looks good' }];
const MESSAGE_CONTENT = [{ type: 'text', text: 'Review Ten years' }];
const DATASET = { id: DATASET_ID, projectId: 'p1', name: 'Resumes' };
const TEST_CASE = { id: 't1', datasetId: DATASET_ID, variableNames: ['resume'] };

type SourceChanges = {
	template?: null;
	content?: typeof MESSAGE_CONTENT;
	systemPrompt?: string | null;
	reply?: null;
};

function source(changes: SourceChanges = {}) {
	const { template = TEMPLATE, content = MESSAGE_CONTENT, systemPrompt = 'Be brief.' } = changes;
	const variableValues = template === null ? null : VALUES;
	const reply = {
		modelId: 'ollama:first',
		modelName: 'First',
		content: CONTENT,
		finishReason: 'length'
	};
	return {
		message: { id: MESSAGE_ID, conversationId: 'c1', content, template, variableValues },
		chat: { projectId: 'p1', systemPrompt, temperature: 0.3 },
		reply: changes.reply === null ? null : reply
	};
}

// The answers come in the order the service asks: message, first message, dataset, test case.
function prepare(row = source(), { firstId = MESSAGE_ID, dataset = [DATASET] as unknown[] } = {}) {
	answers.push([row], [{ id: firstId }], dataset, [TEST_CASE]);
}

function save(dataset: { id: string } | { name: string } = { id: DATASET_ID }) {
	const request = {
		messageId: MESSAGE_ID,
		modelId: 'ollama:first',
		name: 'Career gap',
		note: '',
		dataset
	};
	return saveTestCase({ userId: 'u1', request });
}

const insertedTestCases = (): unknown[] =>
	written.filter((values) => Object.hasOwn(values as object, 'datasetId'));

beforeEach(() => {
	answers.length = 0;
	written.length = 0;
	outcome.rolledBack = false;
});

describe('saving a test case', () => {
	it("copies the message, the chat's settings and the model's reply", async () => {
		prepare();

		expect((await save()).status).toBe('saved');
		expect(insertedTestCases()).toEqual([
			expect.objectContaining({
				datasetId: DATASET_ID,
				plainText: null,
				template: TEMPLATE,
				variableValues: VALUES,
				originalExchange: {
					systemPrompt: 'Be brief.',
					plainText: null,
					template: TEMPLATE,
					variableValues: VALUES,
					temperature: 0.3,
					modelId: 'ollama:first',
					modelName: 'First',
					reply: CONTENT,
					finishReason: 'length'
				}
			})
		]);
	});

	it.each([
		[null, DEFAULT_SYSTEM_PROMPT],
		['', '']
	])("saves the chat's system prompt %j as %j", async (systemPrompt, expected) => {
		prepare(source({ systemPrompt }));
		await save();

		expect(insertedTestCases()).toEqual([
			expect.objectContaining({
				originalExchange: expect.objectContaining({ systemPrompt: expected })
			})
		]);
	});

	it('needs a message of the user', async () => {
		answers.push([]);

		expect(await save()).toEqual({ status: 'message_not_found' });
		expect(written).toEqual([]);
	});

	it('copies a message without variables exactly, with its braces', async () => {
		const text = 'Explain {{name}}';
		prepare(source({ template: null, content: [{ type: 'text', text }] }));
		await save();

		const inputs = { plainText: text, template: null, variableValues: {} };
		expect(insertedTestCases()).toEqual([
			expect.objectContaining({ ...inputs, originalExchange: expect.objectContaining(inputs) })
		]);
	});

	it("refuses a message that isn't the chat's first", async () => {
		prepare(source(), { firstId: 'earlier' });

		expect(await save()).toEqual({ status: 'not_allowed' });
		expect(written).toEqual([]);
	});

	it('needs a reply from the model', async () => {
		prepare(source({ reply: null }));

		expect(await save()).toEqual({ status: 'no_reply' });
		expect(written).toEqual([]);
	});

	it("saves nothing to a dataset that isn't in the message's project", async () => {
		prepare(source(), { dataset: [] });

		expect(await save()).toEqual({ status: 'dataset_not_found' });
		expect(insertedTestCases()).toEqual([]);
	});

	it("doesn't keep a new dataset when the test case name is taken", async () => {
		answers.push([source()], [{ id: MESSAGE_ID }], [DATASET], []);

		expect(await save({ name: 'Resumes' })).toEqual({ status: 'name_taken' });
		expect(outcome.rolledBack).toBe(true);
	});

	it('passes a database failure on', async () => {
		const failure = new Error('connection lost');
		answers.push(failure);

		await expect(save()).rejects.toBe(failure);
	});
});

const CASE_ID = '33333333-3333-4333-8333-333333333333';
const SAVED_AT = new Date('2026-12-01T10:00:00.000Z');
const CURRENT = {
	plainText: null,
	template: 'Review {{cv}}',
	variableValues: { cv: 'Junior' },
	updatedAt: SAVED_AT
};
const updatedAt = SAVED_AT.toISOString();
const target = { id: CASE_ID, userId: 'u1' };

// The answers come in the order the service asks: dataset, current version, saved test case.
function prepareEdit(current: object[] = [CURRENT]) {
	answers.push([{ id: DATASET_ID }], current, [TEST_CASE]);
}

describe('editing a test case', () => {
	const edit = { updatedAt, name: 'Gap', note: '' };

	it('leaves the inputs alone when only the name or note changed', async () => {
		prepareEdit();
		expect((await updateTestCase({ ...target, edit })).status).toBe('saved');
		expect(written[1]).toEqual({ name: 'Gap', note: '', updatedAt: expect.any(Date) });
	});

	it('never writes the original exchange', async () => {
		prepareEdit();
		const inputs = { plainText: 'Hi', template: null, variableValues: {} };
		await updateTestCase({ ...target, edit: { ...edit, inputs } });
		expect(written[1]).toMatchObject(inputs);
		expect(written[1]).not.toHaveProperty('originalExchange');
	});

	it('refuses a version that is out of date, and undoes the new dataset date', async () => {
		prepareEdit([{ ...CURRENT, updatedAt: new Date() }]);
		expect(await updateTestCase({ ...target, edit })).toEqual({ status: 'changed' });
		expect(written).toHaveLength(1);
		expect(outcome.rolledBack).toBe(true);
	});

	it('adds a matched value and keeps the message, its mode and the source', async () => {
		prepareEdit();
		const values = { resume: { source: 'cv' } };
		await saveTestCaseValues({ ...target, updatedAt, values });
		expect(written[1]).toEqual({
			variableValues: { cv: 'Junior', resume: 'Junior' },
			updatedAt: expect.any(Date)
		});
	});

	it('refuses values that would make the test case too long', async () => {
		prepareEdit();
		const values = { job: { text: 'a'.repeat(200_000) } };
		const result = await saveTestCaseValues({ ...target, updatedAt, values });
		expect(result).toEqual({ status: 'invalid', message: INPUTS_TOO_LONG });
		expect(written).toHaveLength(1);
	});
});

it('creates a test case without an original exchange', async () => {
	answers.push([DATASET], [TEST_CASE]);
	const inputs = { plainText: null, template: null, variableValues: { cv: 'Priya' } };
	const values = { name: 'Priya', note: '', inputs };
	await createTestCase({ userId: 'u1', datasetId: DATASET_ID, values });
	expect(insertedTestCases()).toEqual([
		expect.objectContaining({ ...inputs, originalExchange: null })
	]);
});
