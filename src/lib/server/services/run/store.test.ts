import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Additions } from '$lib/utils/testCaseInputs';
import { createRun, getResult, markSent, startNextResult } from './store';

const { answers, written, outcome } = vi.hoisted(() => ({
	answers: [] as unknown[][],
	written: [] as unknown[],
	outcome: { rolledBack: false }
}));

// Each query takes the next prepared answer, whatever methods it chains.
vi.mock('$lib/server/db', () => {
	const query = (): unknown =>
		new Proxy(
			{},
			{
				get: (_, method) => {
					if (method === 'then') {
						return (resolve: (rows: unknown) => void) => resolve(answers.shift() ?? []);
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

const DATASET_ID = '11111111-1111-4111-8111-111111111111';
const PROMPT_ID = '22222222-2222-4222-8222-222222222222';
const NEWER_ID = '33333333-3333-4333-8333-333333333333';
const OLDER_ID = '44444444-4444-4444-8444-444444444444';
const SAVED_AT = new Date('2026-12-01T10:00:00.000Z');
const EDITED_AT = new Date('2026-12-02T10:00:00.000Z');

const DATASET = { id: DATASET_ID, name: 'Resumes', projectId: 'p1' };
const PROMPT = {
	id: PROMPT_ID,
	name: 'Reviewer',
	systemPrompt: 'Be brief.',
	userMessage: 'Check {{resume}}',
	updatedAt: SAVED_AT
};
const REPLY = [{ type: 'text', text: 'Looks good' }];
const ORIGINAL_EXCHANGE = {
	systemPrompt: 'Old prompt',
	plainText: null,
	template: 'Old {{resume}}',
	variableValues: { resume: 'Old resume' },
	temperature: 0.3,
	modelId: 'ollama:old',
	modelName: 'Old',
	reply: REPLY,
	finishReason: 'length'
};
const RUN = { id: 'r1', projectId: 'p1' };
const ACTIVE_RUN = { id: 'r0', projectId: 'p2', projectName: 'Other' };

function testCase(id: string, changes: object = {}) {
	return {
		id,
		datasetId: DATASET_ID,
		name: `Case ${id[0]}`,
		note: 'Missed the gap',
		plainText: null,
		template: 'Old {{resume}}',
		variableValues: { resume: `Resume ${id[0]}`, unused: 'x' },
		originalExchange: ORIGINAL_EXCHANGE,
		updatedAt: SAVED_AT,
		...changes
	};
}

// The answers come in the order the store asks: dataset, prompt, test cases, run, results.
function prepare({
	dataset = [DATASET] as unknown[],
	prompt = [PROMPT] as unknown[],
	cases = [testCase(NEWER_ID), testCase(OLDER_ID)] as unknown[],
	run = [RUN] as unknown[]
} = {}): void {
	answers.push(dataset, prompt, cases, run);
}

function start(additions: Record<string, Additions> = {}) {
	const version = (id: string) => ({ id, updatedAt: SAVED_AT.toISOString() });
	const sent = (id: string) => ({
		...version(id),
		...(additions[id] && { additions: additions[id] })
	});
	const request = {
		datasetId: DATASET_ID,
		prompt: version(PROMPT_ID),
		modelId: 'deepseek:chat',
		modelName: 'DeepSeek Chat',
		temperature: 0.7,
		testCases: [sent(OLDER_ID), sent(NEWER_ID)]
	};
	return createRun({ userId: 'u1', request });
}

beforeEach(() => {
	answers.length = 0;
	written.length = 0;
	outcome.rolledBack = false;
});

describe('starting a run', () => {
	it('saves the run and one waiting result per test case, in the order of the database', async () => {
		prepare();

		expect(await start()).toEqual({ status: 'started', run: RUN });
		expect(written).toEqual([
			expect.objectContaining({
				projectId: 'p1',
				userId: 'u1',
				promptId: PROMPT_ID,
				datasetId: DATASET_ID,
				promptName: 'Reviewer',
				systemPrompt: 'Be brief.',
				userMessage: 'Check {{resume}}',
				datasetName: 'Resumes',
				provider: 'deepseek',
				modelId: 'deepseek:chat',
				modelName: 'DeepSeek Chat',
				temperature: 0.7,
				status: 'running'
			}),
			[
				expect.objectContaining({
					runId: 'r1',
					testCaseId: NEWER_ID,
					position: 0,
					status: 'waiting'
				}),
				expect.objectContaining({
					runId: 'r1',
					testCaseId: OLDER_ID,
					position: 1,
					status: 'waiting'
				})
			]
		]);
	});

	it('copies everything of a test case', async () => {
		prepare();
		await start();

		expect((written[1] as unknown[])[0]).toMatchObject({
			name: 'Case 3',
			note: 'Missed the gap',
			template: 'Check {{resume}}',
			variableValues: { resume: 'Resume 3', unused: 'x' },
			systemPrompt: 'Be brief.',
			userMessage: 'Check Resume 3',
			originalExchange: ORIGINAL_EXCHANGE
		});
	});

	it('copies a test case that was made by hand', async () => {
		prepare({ cases: [testCase(NEWER_ID, { originalExchange: null }), testCase(OLDER_ID)] });
		await start();

		expect((written[1] as unknown[])[0]).toMatchObject({ originalExchange: null });
	});

	it('refuses when the prompt changed or a test case was deleted', async () => {
		prepare({ prompt: [{ ...PROMPT, updatedAt: EDITED_AT }], cases: [testCase(NEWER_ID)] });

		expect(await start()).toEqual({
			status: 'changed',
			changes: { prompt: 'changed', changedIds: [], deletedIds: [OLDER_ID] }
		});
		expect(written).toEqual([]);
	});

	it('undoes everything when another run is active', async () => {
		prepare({ run: [] });
		answers.push([ACTIVE_RUN]);

		expect(await start()).toEqual({ status: 'active', activeRun: ACTIVE_RUN });
		expect(outcome.rolledBack).toBe(true);
	});

	it("refuses someone else's dataset", async () => {
		prepare({ dataset: [] });

		expect(await start()).toEqual({ status: 'dataset_not_found' });
		expect(written).toEqual([]);
	});

	it('refuses a test case that lacks a value', async () => {
		prepare({
			cases: [testCase(NEWER_ID), testCase(OLDER_ID, { variableValues: { unused: 'x' } })]
		});

		expect(await start()).toMatchObject({ status: 'invalid' });
		expect(written).toEqual([]);
	});

	it('saves added values under the names that were used', async () => {
		prepare({ prompt: [{ ...PROMPT, userMessage: '{{cv}} for {{job}}' }] });
		const cv = { source: 'resume' };
		await start({
			[NEWER_ID]: { cv, job: { text: 'PM' } },
			[OLDER_ID]: { cv, job: { text: 'Nurse' } }
		});

		expect(written[1]).toMatchObject([
			{
				template: '{{cv}} for {{job}}',
				variableValues: { resume: 'Resume 3', unused: 'x', cv: 'Resume 3', job: 'PM' },
				userMessage: 'Resume 3 for PM'
			},
			{ userMessage: 'Resume 4 for Nurse' }
		]);
	});

	it('names every test case that lacks a value', async () => {
		prepare({ prompt: [{ ...PROMPT, userMessage: '{{job}}' }] });
		const result = await start();
		expect(result).toMatchObject({ status: 'invalid' });
		expect(result).toHaveProperty('message', expect.stringMatching(/"Case 3".*"Case 4"/));
		expect(written).toEqual([]);
	});
});

describe('sending', () => {
	const ids = { runId: 'r1', resultId: 'x' };

	it('has no sent time when a result is only picked up', async () => {
		answers.push([{ id: 'r1' }], [{ id: 'x', systemPrompt: '', userMessage: 'Hi' }]);
		await startNextResult('r1');
		expect(written).toEqual([{ status: 'running' }]);
	});

	it('records the time only while the run is active', async () => {
		answers.push([{ id: 'r1' }]);
		expect(await markSent(ids)).toBe(true);
		expect(written).toEqual([{ startedAt: expect.any(Date) }]);

		answers.length = written.length = 0;
		expect(await markSent(ids)).toBe(false);
		expect(written).toEqual([]);
	});
});

it("returns a result with its run's prompt", async () => {
	const prompt = { id: PROMPT_ID, systemPrompt: 'Be brief.', userMessage: '' };
	answers.push([{ result: { id: 'x' }, prompt }]);
	const ids = { runId: DATASET_ID, resultId: OLDER_ID, userId: 'u1' };
	expect(await getResult(ids)).toEqual({ id: 'x', prompt });
});
