import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assistantResponses, conversations, messages } from '$lib/server/db/schema';
import { DEFAULT_SYSTEM_PROMPT } from '$lib/utils/chatSettings';
import { generateTitle, getConversation, saveTurn } from './conversation';

const { insert, update, setTitle, dbInsert, findConversation, findEvaluation } = vi.hoisted(() => ({
	insert: vi.fn(),
	update: vi.fn(),
	setTitle: vi.fn(),
	dbInsert: vi.fn(),
	findConversation: vi.fn(),
	findEvaluation: vi.fn()
}));

vi.mock('$lib/server/db', () => ({
	db: {
		insert: dbInsert,
		update: () => ({ set: setTitle }),
		select: () => ({ from: () => ({ where: () => ({}) }) }),
		query: {
			conversations: { findFirst: findConversation },
			evaluations: { findFirst: findEvaluation }
		},
		transaction: (fn: (tx: unknown) => unknown) => fn({ insert, update })
	}
}));

const MESSAGE = { id: 'm1', conversationId: 'c1', createdAt: new Date(1000) };

let inserted: Map<unknown, unknown>;
let saveReplies: (rows: unknown[]) => Promise<unknown[]>;

beforeEach(() => {
	vi.resetAllMocks();
	inserted = new Map();
	saveReplies = async (rows) => rows;
	insert.mockImplementation((table: unknown) => ({
		values: (rows: unknown) => ({
			returning: () => {
				inserted.set(table, rows);
				return table === messages ? Promise.resolve([MESSAGE]) : saveReplies(rows as unknown[]);
			}
		})
	}));
	update.mockReturnValue({ set: () => ({ where: () => Promise.resolve() }) });
});

function replies(...modelIds: string[]) {
	return modelIds.map((modelId) => ({ modelId, content: `from ${modelId}` }));
}

describe('getConversation', () => {
	it('returns the latest evaluation of the chat with one query', async () => {
		const turns = ['m1', 'm2', 'm3'].map((id) => ({ id, assistantResponses: [] }));
		findConversation.mockResolvedValue({ id: 'c1', messages: turns });
		findEvaluation.mockResolvedValue({ id: 'e1', messageId: 'm2' });

		const conversation = await getConversation('c1', 'u1');

		expect(conversation?.latestEvaluation).toEqual({ id: 'e1', messageId: 'm2' });
		expect(conversation?.messages).toEqual(turns);
		expect(findEvaluation).toHaveBeenCalledOnce();
	});

	it.each([
		['the default for a chat older than system prompts', null, DEFAULT_SYSTEM_PROMPT],
		['none for a chat that was sent none', '', ''],
		["the chat's own", 'Be brief.', 'Be brief.']
	])('returns %s', async (_, systemPrompt, expected) => {
		findConversation.mockResolvedValue({ id: 'c1', messages: [], systemPrompt });
		expect((await getConversation('c1', 'u1'))?.systemPrompt).toBe(expected);
	});

	it('returns null for a chat that was never evaluated', async () => {
		findConversation.mockResolvedValue({ id: 'c1', messages: [] });
		findEvaluation.mockResolvedValue(undefined);

		expect((await getConversation('c1', 'u1'))?.latestEvaluation).toBeNull();
	});
});

describe('saveTurn', () => {
	it('saves the message and its replies in one transaction', async () => {
		const turn = await saveTurn({
			conversationId: 'c1',
			content: 'hello',
			replies: replies('ollama:a', 'ollama:b')
		});

		expect(inserted.get(messages)).toEqual({
			conversationId: 'c1',
			role: 'user',
			content: [{ type: 'text', text: 'hello' }]
		});
		expect(inserted.get(assistantResponses)).toMatchObject([
			{ messageId: 'm1', conversationId: 'c1', content: [{ type: 'text', text: 'from ollama:a' }] },
			{ messageId: 'm1', conversationId: 'c1', content: [{ type: 'text', text: 'from ollama:b' }] }
		]);
		expect(update).toHaveBeenCalledWith(conversations);
		expect(dbInsert).not.toHaveBeenCalled();
		expect(turn.id).toBe('m1');
		expect(turn.assistantResponses).toHaveLength(2);
	});

	it('saves a template and its values beside the final text', async () => {
		const filled = { template: 'Hi {{a}}', values: { a: 'Ana' } };
		await saveTurn({
			conversationId: 'c1',
			content: 'Hi Ana',
			filled,
			replies: replies('ollama:a')
		});

		expect(inserted.get(messages)).toMatchObject({
			content: [{ type: 'text', text: 'Hi Ana' }],
			template: filled.template,
			variableValues: filled.values
		});
	});

	it('keeps three replies in pane order', async () => {
		await saveTurn({
			conversationId: 'c1',
			content: 'hello',
			replies: replies('ollama:a', 'ollama:b', 'ollama:c')
		});

		const rows = inserted.get(assistantResponses) as { modelId: string; createdAt: Date }[];
		expect(rows.map((r) => r.modelId)).toEqual(['ollama:a', 'ollama:b', 'ollama:c']);
		expect(rows.map((r) => r.createdAt.getTime())).toEqual([1000, 1001, 1002]);
	});

	it('fails the whole turn when saving a reply fails', async () => {
		saveReplies = () => Promise.reject(new Error('insert failed'));

		await expect(
			saveTurn({ conversationId: 'c1', content: 'hello', replies: replies('ollama:a') })
		).rejects.toThrow('insert failed');
	});

	it('derives provider, model name and total tokens', async () => {
		await saveTurn({
			conversationId: 'c1',
			content: 'hello',
			replies: [
				{ modelId: 'ollama:qwen3:8b', content: 'a', inputTokens: 10, outputTokens: 20 },
				{ modelId: 'deepseek:chat', content: 'b', inputTokens: 10 }
			]
		});

		expect(inserted.get(assistantResponses)).toMatchObject([
			{ provider: 'ollama', modelName: 'qwen3:8b', totalTokens: 30 },
			{ provider: 'deepseek', modelName: 'chat', totalTokens: null }
		]);
	});
});

describe('generateTitle', () => {
	const PLAIN = { template: null, variableValues: null };
	const template = 'Reply to this {{productName}} ticket: {{ticket}}';

	it.each([
		['the text of an ordinary message', 'Hi {{name}}', PLAIN, 'Hi {{name}}'],
		['50 characters at most', 'a'.repeat(51), PLAIN, `${'a'.repeat(47)}...`],
		[
			'the values, in template order',
			'final text',
			{ template, variableValues: { ticket: 'Login\n\nfails', productName: 'Acme CRM' } },
			'Acme CRM · Login fails'
		],
		[
			'50 characters of the values at most',
			'final text',
			{ template, variableValues: { ticket: 'a'.repeat(60), productName: 'Acme' } },
			`Acme · ${'a'.repeat(40)}...`
		]
	])('uses %s', async (_, text, variables, title) => {
		setTitle.mockReturnValue({ where: () => Promise.resolve() });
		const message = { content: [{ type: 'text', text }], ...variables };
		findConversation.mockResolvedValue({ id: 'c1', messages: [message] });

		await generateTitle('c1', 'u1');

		expect(setTitle).toHaveBeenCalledExactlyOnceWith({ title });
	});
});
