import { pgTable, serial, text, timestamp, uuid, integer, jsonb } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable('users', {
	id: serial('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	createdAt: timestamp('created_at').defaultNow().notNull()
});

export const conversations = pgTable('conversations', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: integer('user_id').references(() => users.id),
	title: text('title'),
	createdAt: timestamp('created_at').defaultNow().notNull(),
	updatedAt: timestamp('updated_at').defaultNow().notNull()
});

export const messages = pgTable('messages', {
	id: uuid('id').primaryKey().defaultRandom(),
	conversationId: uuid('conversation_id')
		.notNull()
		.references(() => conversations.id, { onDelete: 'cascade' }),
	role: text('role', { enum: ['user', 'system'] }).notNull(),
	content: jsonb('content').notNull().$type<ContentBlock[]>(),
	createdAt: timestamp('created_at').defaultNow().notNull()
});

export const assistantResponses = pgTable('assistant_responses', {
	id: uuid('id').primaryKey().defaultRandom(),
	messageId: uuid('message_id')
		.notNull()
		.references(() => messages.id, { onDelete: 'cascade' }),
	conversationId: uuid('conversation_id')
		.notNull()
		.references(() => conversations.id, { onDelete: 'cascade' }),
	content: jsonb('content').notNull().$type<ContentBlock[]>(),
	modelId: text('model_id').notNull(),
	provider: text('provider').notNull(),
	modelName: text('model_name').notNull(),
	inputTokens: integer('input_tokens'),
	outputTokens: integer('output_tokens'),
	totalTokens: integer('total_tokens'),
	ttftMs: integer('ttft_ms'),
	totalLatencyMs: integer('total_latency_ms'),
	finishReason: text('finish_reason'),
	metadata: jsonb('metadata').$type<Record<string, unknown>>(),
	createdAt: timestamp('created_at').defaultNow().notNull()
});

// Relations
export const conversationsRelations = relations(conversations, ({ one, many }) => ({
	user: one(users, {
		fields: [conversations.userId],
		references: [users.id]
	}),
	messages: many(messages),
	assistantResponses: many(assistantResponses)
}));

export const messagesRelations = relations(messages, ({ one, many }) => ({
	conversation: one(conversations, {
		fields: [messages.conversationId],
		references: [conversations.id]
	}),
	assistantResponses: many(assistantResponses)
}));

export const assistantResponsesRelations = relations(assistantResponses, ({ one }) => ({
	message: one(messages, {
		fields: [assistantResponses.messageId],
		references: [messages.id]
	}),
	conversation: one(conversations, {
		fields: [assistantResponses.conversationId],
		references: [conversations.id]
	})
}));

// Content block type
export type ContentBlock =
	| { type: 'text'; text: string }
	| { type: 'code'; text: string; language?: string };
