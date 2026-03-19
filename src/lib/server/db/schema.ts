import {
	pgTable,
	text,
	timestamp,
	uuid,
	integer,
	jsonb,
	boolean,
	unique
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// better-auth managed tables
export const user = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: boolean('email_verified').notNull().default(false),
	image: text('image'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const session = pgTable('session', {
	id: text('id').primaryKey(),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	token: text('token').notNull().unique(),
	expiresAt: timestamp('expires_at').notNull(),
	ipAddress: text('ip_address'),
	userAgent: text('user_agent'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const account = pgTable('account', {
	id: text('id').primaryKey(),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	accountId: text('account_id').notNull(),
	providerId: text('provider_id').notNull(),
	accessToken: text('access_token'),
	refreshToken: text('refresh_token'),
	accessTokenExpiresAt: timestamp('access_token_expires_at'),
	refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
	scope: text('scope'),
	idToken: text('id_token'),
	password: text('password'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const verification = pgTable('verification', {
	id: text('id').primaryKey(),
	identifier: text('identifier').notNull(),
	value: text('value').notNull(),
	expiresAt: timestamp('expires_at').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const apiKeys = pgTable(
	'api_keys',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		provider: text('provider').notNull(),
		encryptedKey: text('encrypted_key').notNull(),
		iv: text('iv').notNull(),
		last4: text('last4').notNull(),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(t) => [unique().on(t.userId, t.provider)]
);

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
	user: one(user, {
		fields: [apiKeys.userId],
		references: [user.id]
	})
}));

// App tables
export const conversations = pgTable('conversations', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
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
	user: one(user, {
		fields: [conversations.userId],
		references: [user.id]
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
