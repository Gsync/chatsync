import { db } from '$lib/server/db';
import { conversations, messages, assistantResponses } from '$lib/server/db/schema';
import { eq, desc } from 'drizzle-orm';
import type {
	Conversation,
	Message,
	AssistantResponse,
	NewConversation,
	NewMessage,
	NewAssistantResponse,
	ConversationWithMessages
} from '$lib/types/database';

export async function createConversation(title?: string): Promise<Conversation> {
	const [conversation] = await db
		.insert(conversations)
		.values({ title })
		.returning();
	return conversation;
}

export async function getConversation(id: string): Promise<ConversationWithMessages | null> {
	const result = await db.query.conversations.findFirst({
		where: eq(conversations.id, id),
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
	content: string
): Promise<Message> {
	const [message] = await db
		.insert(messages)
		.values({
			conversationId,
			role: 'user',
			content: [{ type: 'text', text: content }]
		})
		.returning();

	// Update conversation's updatedAt
	await db
		.update(conversations)
		.set({ updatedAt: new Date() })
		.where(eq(conversations.id, conversationId));

	return message;
}

export async function addAssistantResponse(
	data: Omit<NewAssistantResponse, 'id' | 'createdAt'>
): Promise<AssistantResponse> {
	const [response] = await db
		.insert(assistantResponses)
		.values(data)
		.returning();

	// Update conversation's updatedAt
	await db
		.update(conversations)
		.set({ updatedAt: new Date() })
		.where(eq(conversations.id, data.conversationId));

	return response;
}

export async function listConversations(): Promise<Conversation[]> {
	return db.query.conversations.findMany({
		orderBy: [desc(conversations.updatedAt)]
	});
}

export async function deleteConversation(id: string): Promise<void> {
	await db.delete(conversations).where(eq(conversations.id, id));
}

export async function generateTitle(conversationId: string): Promise<void> {
	const conversation = await db.query.conversations.findFirst({
		where: eq(conversations.id, conversationId),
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

	// Extract text from content blocks
	const textContent = content
		.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
		.map((block) => block.text)
		.join(' ');

	// Truncate to 50 characters
	const title = textContent.length > 50 ? textContent.slice(0, 47) + '...' : textContent;

	await db
		.update(conversations)
		.set({ title })
		.where(eq(conversations.id, conversationId));
}
