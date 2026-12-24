import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assistantResponses, conversations, messages } from '$lib/server/db/schema';
import { saveTurn } from './conversation';

const { insert, update, dbInsert } = vi.hoisted(() => ({
	insert: vi.fn(),
	update: vi.fn(),
	dbInsert: vi.fn()
}));

vi.mock('$lib/server/db', () => ({
	db: {
		insert: dbInsert,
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
