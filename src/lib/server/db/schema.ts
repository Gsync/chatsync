import {
	pgTable,
	text,
	timestamp,
	uuid,
	integer,
	jsonb,
	boolean,
	check,
	doublePrecision,
	index,
	unique,
	uniqueIndex
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';
import type { ResultStatus, RunErrorCause, RunStatus } from '$lib/utils/run';

export type RubricCriterion = {
	name: string;
	description: string;
	weight?: 1 | 2 | 3;
	mustPass?: boolean;
};

export type CriterionScore = {
	criterion: string;
	score: number;
	justification: string;
};

export type RankingEntry = {
	responseRef: string;
	rank: number;
	assistantResponseId?: string;
	overall?: number;
	cappedBy?: string | null;
};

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
export const projects = pgTable(
	'projects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at').defaultNow().notNull()
	},
	(t) => [uniqueIndex('projects_user_id_lower_name_unique').on(t.userId, sql`lower(${t.name})`)]
);

export const conversations = pgTable('conversations', {
	id: uuid('id').primaryKey().defaultRandom(),
	projectId: uuid('project_id')
		.notNull()
		.references(() => projects.id, { onDelete: 'cascade' }),
	title: text('title'),
	// Empty means none was sent. Null means the chat is older than this column and used the default.
	systemPrompt: text('system_prompt'),
	// Null means the model's own default.
	temperature: doublePrecision('temperature'),
	judgeModelId: text('judge_model_id'),
	createdAt: timestamp('created_at').defaultNow().notNull(),
	updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// An empty text means there is none. A prompt needs at least one of the two.
export const prompts = pgTable(
	'prompts',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		systemPrompt: text('system_prompt').notNull(),
		userMessage: text('user_message').notNull(),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at').defaultNow().notNull()
	},
	(t) => [
		uniqueIndex('prompts_project_id_lower_name_unique').on(t.projectId, sql`lower(${t.name})`),
		check('prompts_has_text', sql`${t.systemPrompt} <> '' OR ${t.userMessage} <> ''`)
	]
);

export const messages = pgTable(
	'messages',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		conversationId: uuid('conversation_id')
			.notNull()
			.references(() => conversations.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ['user', 'system'] }).notNull(),
		// Always the text the models received, with any variables filled in.
		content: jsonb('content').notNull().$type<ContentBlock[]>(),
		// Both null for a message without variables. The template gives the values their order.
		template: text('template'),
		variableValues: jsonb('variable_values').$type<Record<string, string>>(),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(t) => [
		check(
			'messages_template_has_values',
			sql`(${t.template} IS NULL) = (${t.variableValues} IS NULL)`
		)
	]
);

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

export const datasets = pgTable(
	'datasets',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		// Also changes when a test case is added, edited or deleted.
		updatedAt: timestamp('updated_at').defaultNow().notNull()
	},
	(t) => [
		uniqueIndex('datasets_project_id_lower_name_unique').on(t.projectId, sql`lower(${t.name})`)
	]
);

// The inputs can be edited. The original exchange is a copy of a chat's first turn, and never changes.
export const testCases = pgTable(
	'test_cases',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		datasetId: uuid('dataset_id')
			.notNull()
			.references(() => datasets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		// Empty means there is none.
		note: text('note').notNull(),
		// Sent as typed, including any braces. At most one of this and the template is set.
		plainText: text('plain_text'),
		template: text('template'),
		variableValues: jsonb('variable_values').notNull().$type<Record<string, string>>(),
		// Null means that the test case was made by hand.
		originalExchange: jsonb('original_exchange').$type<OriginalExchange>(),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at').defaultNow().notNull()
	},
	(t) => [
		uniqueIndex('test_cases_dataset_id_lower_name_unique').on(t.datasetId, sql`lower(${t.name})`),
		check('test_cases_one_message', sql`${t.plainText} IS NULL OR ${t.template} IS NULL`),
		check('test_cases_message_not_blank', sql`${t.plainText} ~ '\\S' AND ${t.template} ~ '\\S'`),
		check(
			'test_cases_has_input',
			sql`num_nonnulls(${t.plainText}, ${t.template}) > 0 OR ${t.variableValues} <> '{}'::jsonb`
		)
	]
);

// Copies everything it uses, so later edits and deletes never change it.
export const runs = pgTable(
	'runs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		// Only for the index below. Access is checked through the project.
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		// No foreign keys: these stay when the prompt or dataset is deleted.
		promptId: uuid('prompt_id').notNull(),
		datasetId: uuid('dataset_id').notNull(),
		promptName: text('prompt_name').notNull(),
		// Empty means none is sent.
		systemPrompt: text('system_prompt').notNull(),
		// Empty means that each test case's own message is used.
		userMessage: text('user_message').notNull(),
		datasetName: text('dataset_name').notNull(),
		provider: text('provider').notNull(),
		modelId: text('model_id').notNull(),
		modelName: text('model_name').notNull(),
		// Null means the model's own default.
		temperature: doublePrecision('temperature'),
		status: text('status').notNull().$type<RunStatus>(),
		errorCause: text('error_cause').$type<RunErrorCause>(),
		errorMessage: text('error_message'),
		startedAt: timestamp('started_at').notNull(),
		endedAt: timestamp('ended_at')
	},
	(t) => [
		uniqueIndex('runs_one_active_per_user')
			.on(t.userId)
			.where(sql`${t.status} = 'running'`),
		index('runs_project_id_started_at').on(t.projectId, t.startedAt)
	]
);

export const runResults = pgTable(
	'run_results',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		runId: uuid('run_id')
			.notNull()
			.references(() => runs.id, { onDelete: 'cascade' }),
		// No foreign key: comparing two runs needs the ID after the test case is deleted.
		testCaseId: uuid('test_case_id').notNull(),
		position: integer('position').notNull(),
		name: text('name').notNull(),
		note: text('note').notNull(),
		// Null means that the user message was sent as typed.
		template: text('template'),
		variableValues: jsonb('variable_values').notNull().$type<Record<string, string>>(),
		// Exactly what is sent.
		systemPrompt: text('system_prompt').notNull(),
		userMessage: text('user_message').notNull(),
		originalExchange: jsonb('original_exchange').$type<OriginalExchange>(),
		status: text('status').notNull().$type<ResultStatus>(),
		errorCause: text('error_cause').$type<RunErrorCause>(),
		errorMessage: text('error_message'),
		reply: text('reply'),
		finishReason: text('finish_reason'),
		reportedModelId: text('reported_model_id'),
		isTemperatureIgnored: boolean('is_temperature_ignored').notNull().default(false),
		// Set when the request is sent. A result that was not run but has one was cut short.
		startedAt: timestamp('started_at'),
		ttftMs: integer('ttft_ms'),
		totalLatencyMs: integer('total_latency_ms'),
		inputTokens: integer('input_tokens'),
		outputTokens: integer('output_tokens')
	},
	(t) => [uniqueIndex('run_results_run_id_position_unique').on(t.runId, t.position)]
);

export const userPreferences = pgTable('user_preferences', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	evalRubric: jsonb('eval_rubric').$type<RubricCriterion[]>(),
	evalLimitLocal: integer('eval_limit_local'),
	evalLimitCloud: integer('eval_limit_cloud')
});

export const evaluations = pgTable('evaluations', {
	id: uuid('id').primaryKey().defaultRandom(),
	messageId: uuid('message_id')
		.notNull()
		.references(() => messages.id, { onDelete: 'cascade' }),
	conversationId: uuid('conversation_id')
		.notNull()
		.references(() => conversations.id, { onDelete: 'cascade' }),
	judgeModelId: text('judge_model_id').notNull(),
	judgeProvider: text('judge_provider').notNull(),
	judgeModelName: text('judge_model_name').notNull(),
	rubric: jsonb('rubric').notNull().$type<RubricCriterion[]>(),
	ranking: jsonb('ranking').notNull().$type<RankingEntry[]>(),
	verdict: text('verdict'),
	createdAt: timestamp('created_at').defaultNow().notNull()
});

export const evaluationScores = pgTable('evaluation_scores', {
	id: uuid('id').primaryKey().defaultRandom(),
	evaluationId: uuid('evaluation_id')
		.notNull()
		.references(() => evaluations.id, { onDelete: 'cascade' }),
	assistantResponseId: uuid('assistant_response_id')
		.notNull()
		.references(() => assistantResponses.id, { onDelete: 'cascade' }),
	criteria: jsonb('criteria').notNull().$type<CriterionScore[]>(),
	overall: integer('overall').notNull(),
	rank: integer('rank'),
	isSelfEvaluated: boolean('is_self_evaluated').notNull().default(false),
	summary: text('summary')
});

// Relations
export const conversationsRelations = relations(conversations, ({ one, many }) => ({
	project: one(projects, {
		fields: [conversations.projectId],
		references: [projects.id]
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

export const evaluationsRelations = relations(evaluations, ({ one, many }) => ({
	message: one(messages, { fields: [evaluations.messageId], references: [messages.id] }),
	conversation: one(conversations, {
		fields: [evaluations.conversationId],
		references: [conversations.id]
	}),
	scores: many(evaluationScores)
}));

export const evaluationScoresRelations = relations(evaluationScores, ({ one }) => ({
	evaluation: one(evaluations, {
		fields: [evaluationScores.evaluationId],
		references: [evaluations.id]
	}),
	assistantResponse: one(assistantResponses, {
		fields: [evaluationScores.assistantResponseId],
		references: [assistantResponses.id]
	})
}));

export const datasetsRelations = relations(datasets, ({ one, many }) => ({
	project: one(projects, { fields: [datasets.projectId], references: [projects.id] }),
	testCases: many(testCases)
}));

export const testCasesRelations = relations(testCases, ({ one }) => ({
	dataset: one(datasets, { fields: [testCases.datasetId], references: [datasets.id] })
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
	user: one(user, { fields: [userPreferences.userId], references: [user.id] })
}));

// Content block type
export type ContentBlock =
	| { type: 'text'; text: string }
	| { type: 'code'; text: string; language?: string };

// Exactly one of plainText and template is set. The final text of a template isn't stored, because
// fillVariables() gives the same text again. Before that function changes, store the final text here.
export type OriginalExchange = {
	// Empty means none was sent.
	systemPrompt: string;
	plainText: string | null;
	template: string | null;
	variableValues: Record<string, string>;
	// What the chat asked for, which a model can ignore. Null means the model's own default.
	temperature: number | null;
	modelId: string;
	modelName: string;
	reply: ContentBlock[];
	finishReason: string | null;
};
