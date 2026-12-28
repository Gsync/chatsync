import { db } from '$lib/server/db';
import { conversations, messages, assistantResponses } from '$lib/server/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { getLatestEvaluation } from '$lib/server/services/evaluation';
import { getProject, isInProjectOf } from '$lib/server/services/project';
import { DEFAULT_SYSTEM_PROMPT, type ChatSettings } from '$lib/utils/chatSettings';
import { describeValues, type FilledTemplate } from '$lib/utils/variables';
import type {
	Conversation,
	ConversationSummary,
	Message,
	NewAssistantResponse,
	ReplyPayload,
	SavedTurn,
	ConversationWithMessages
} from '$lib/types/database';

export async function createConversation(input: {
	projectId: string;
	userId: string;
	title?: string;
	settings: ChatSettings;
}): Promise<Conversation | null> {
	const { projectId, userId, title, settings } = input;
	if (!(await getProject(projectId, userId))) return null;
	const [conversation] = await db
		.insert(conversations)
		.values({ projectId, title, ...settings })
		.returning();
	return conversation;
}

export async function getConversation(
	id: string,
	userId: string
): Promise<ConversationWithMessages | null> {
	const result = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, id), isInProjectOf(userId)),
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

	return {
		...result,
		systemPrompt: result.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
		latestEvaluation: await getLatestEvaluation(id)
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
	filled?: FilledTemplate;
	replies: ReplyPayload[];
}): Promise<SavedTurn> {
	const { conversationId, content, filled, replies } = input;

	return db.transaction(async (tx) => {
		const [message] = await tx
			.insert(messages)
			.values({
				conversationId,
				role: 'user',
				content: [{ type: 'text', text: content }],
				template: filled?.template,
				variableValues: filled?.values
			})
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

export async function listConversations(
	projectId: string,
	userId: string
): Promise<ConversationSummary[] | null> {
	if (!(await getProject(projectId, userId))) return null;
	return db.query.conversations.findMany({
		columns: { systemPrompt: false },
		where: eq(conversations.projectId, projectId),
		orderBy: [desc(conversations.updatedAt)]
	});
}

export async function deleteConversation(id: string, userId: string): Promise<void> {
	const conversation = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, id), isInProjectOf(userId))
	});
	if (!conversation) throw new Error('Conversation not found');

	await db.delete(conversations).where(eq(conversations.id, id));
}

function getTitleText({ template, variableValues, content }: Message): string {
	if (template !== null && variableValues) {
		return describeValues({ template, values: variableValues });
	}
	return content
		.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
		.map((block) => block.text)
		.join(' ');
}

export async function generateTitle(conversationId: string, userId: string): Promise<void> {
	const conversation = await db.query.conversations.findFirst({
		where: and(eq(conversations.id, conversationId), isInProjectOf(userId)),
		with: {
			messages: {
				orderBy: (messages, { asc }) => [asc(messages.createdAt)],
				limit: 1
			}
		}
	});

	if (!conversation?.messages?.[0]) return;

	const text = getTitleText(conversation.messages[0]);
	const title = text.length > 50 ? text.slice(0, 47) + '...' : text;

	await db.update(conversations).set({ title }).where(eq(conversations.id, conversationId));
}
