import { db } from '$lib/server/db';
import { conversations, messages, assistantResponses, evaluations, evaluationScores } from '$lib/server/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { WITH_SCORED_RESPONSES } from '$lib/server/services/evaluation';
import type {
	Conversation,
	Message,
	NewAssistantResponse,
	ReplyPayload,
	SavedTurn,
	ConversationWithMessages,
	EvaluationWithScores
} from '$lib/types/database';

export async function createConversation(userId: string, title?: string): Promise<Conversation> {
	const [conversation] = await db.insert(conversations).values({ userId, title }).returning();
	return conversation;
}

export async function getConversation(
	id: string,
	userId: string
): Promise<ConversationWithMessages | null> {
	const result = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
		with: {
			messages: {
				orderBy: (messages, { asc }) => [asc(messages.createdAt)],
				with: {
					assistantResponses: {
						orderBy: (assistantResponses, { asc }) => [asc(assistantResponses.createdAt)]
					}
				}
			}
		}
	});
	if (!result) return null;

	// Hydrate latest evaluation per message turn
	const messageIds = result.messages.map((m) => m.id);
	const latestEvalsByMessage = new Map<string, EvaluationWithScores>();

	if (messageIds.length > 0) {
		for (const messageId of messageIds) {
			const eval_ = await db.query.evaluations.findFirst({
				where: eq(evaluations.messageId, messageId),
				orderBy: [desc(evaluations.createdAt)],
				with: WITH_SCORED_RESPONSES
			});
			if (eval_) latestEvalsByMessage.set(messageId, eval_ as EvaluationWithScores);
		}
	}

	return {
		...result,
		messages: result.messages.map((m) => ({
			...m,
			latestEvaluation: latestEvalsByMessage.get(m.id) ?? null
		}))
	};
}

function toReplyRow(reply: ReplyPayload, index: number, message: Message): NewAssistantResponse {
	const [provider, ...modelParts] = reply.modelId.split(':');
	const inputTokens = reply.inputTokens ?? null;
	const outputTokens = reply.outputTokens ?? null;

	return {
		messageId: message.id,
		conversationId: message.conversationId,
		content: [{ type: 'text', text: reply.content }],
		modelId: reply.modelId,
		provider,
		modelName: modelParts.join(':'),
		inputTokens,
		outputTokens,
		totalTokens: inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null,
		ttftMs: reply.ttftMs ?? null,
		totalLatencyMs: reply.totalLatencyMs ?? null,
		finishReason: reply.finishReason ?? null,
		// Replies are read back by createdAt, and the default is the same for a whole transaction.
		createdAt: new Date(message.createdAt.getTime() + index)
	};
}

export async function saveTurn(input: {
	conversationId: string;
	content: string;
	replies: ReplyPayload[];
}): Promise<SavedTurn> {
	const { conversationId, content, replies } = input;

	return db.transaction(async (tx) => {
		const [message] = await tx
			.insert(messages)
			.values({ conversationId, role: 'user', content: [{ type: 'text', text: content }] })
			.returning();

		const saved = await tx
			.insert(assistantResponses)
			.values(replies.map((reply, index) => toReplyRow(reply, index, message)))
			.returning();

		await tx
			.update(conversations)
			.set({ updatedAt: new Date() })
			.where(eq(conversations.id, conversationId));

		return { ...message, assistantResponses: saved };
	});
}

export async function listConversations(userId: string): Promise<Conversation[]> {
	return db.query.conversations.findMany({
		where: eq(conversations.userId, userId),
		orderBy: [desc(conversations.updatedAt)]
	});
}

export async function deleteConversation(id: string, userId: string): Promise<void> {
	const conversation = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, id), eq(conversations.userId, userId))
	});
	if (!conversation) throw new Error('Conversation not found');

	await db.delete(conversations).where(eq(conversations.id, id));
}

export async function generateTitle(conversationId: string, userId: string): Promise<void> {
	const conversation = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, conversationId), eq(conversations.userId, userId)),
		with: {
			messages: {
				orderBy: (messages, { asc }) => [asc(messages.createdAt)],
				limit: 1
			}
		}
	});

	if (!conversation?.messages?.[0]) return;

	const firstMessage = conversation.messages[0];
	const content = firstMessage.content;

	const textContent = content
		.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
		.map((block) => block.text)
		.join(' ');

	const title = textContent.length > 50 ? textContent.slice(0, 47) + '...' : textContent;

	await db.update(conversations).set({ title }).where(eq(conversations.id, conversationId));
}
