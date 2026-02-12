import { db } from '$lib/server/db';
import { conversations, messages, assistantResponses } from '$lib/server/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import type {
	Conversation,
	Message,
	AssistantResponse,
	NewAssistantResponse,
	ConversationWithMessages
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
	return result ?? null;
}

export async function addUserMessage(
	conversationId: string,
	content: string,
	userId: string
): Promise<Message> {
	const conversation = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, conversationId), eq(conversations.userId, userId))
	});
	if (!conversation) throw new Error('Conversation not found');

	const [message] = await db
		.insert(messages)
		.values({
			conversationId,
			role: 'user',
			content: [{ type: 'text', text: content }]
		})
		.returning();

	await db
		.update(conversations)
		.set({ updatedAt: new Date() })
		.where(eq(conversations.id, conversationId));

	return message;
}

export async function addAssistantResponse(
	data: Omit<NewAssistantResponse, 'id' | 'createdAt'>
): Promise<AssistantResponse> {
	const [response] = await db.insert(assistantResponses).values(data).returning();

	await db
		.update(conversations)
		.set({ updatedAt: new Date() })
		.where(eq(conversations.id, data.conversationId));

	return response;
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
