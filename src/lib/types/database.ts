import type {
	conversations,
	messages,
	assistantResponses,
	evaluations,
	evaluationScores,
	userPreferences,
	ContentBlock,
	RubricCriterion,
	CriterionScore,
	RankingEntry
} from '$lib/server/db/schema';

// Inferred types from schema
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type AssistantResponse = typeof assistantResponses.$inferSelect;
export type Evaluation = typeof evaluations.$inferSelect;
export type EvaluationScore = typeof evaluationScores.$inferSelect;
export type UserPreferences = typeof userPreferences.$inferSelect;

// Insert types
export type NewConversation = typeof conversations.$inferInsert;
export type NewMessage = typeof messages.$inferInsert;
export type NewAssistantResponse = typeof assistantResponses.$inferInsert;
export type NewEvaluation = typeof evaluations.$inferInsert;
export type NewEvaluationScore = typeof evaluationScores.$inferInsert;

// Re-export content and eval types
export type { ContentBlock, RubricCriterion, CriterionScore, RankingEntry };

// Evaluation with scores (full result for a run)
export type EvaluationWithScores = Evaluation & {
	scores: (EvaluationScore & {
		assistantResponse?: Pick<AssistantResponse, 'modelName' | 'createdAt'> &
			Partial<Pick<AssistantResponse, 'provider' | 'ttftMs' | 'totalLatencyMs' | 'outputTokens'>>;
	})[];
};

// Composite types for queries
export type ConversationWithMessages = Conversation & {
	messages: (Message & {
		assistantResponses: AssistantResponse[];
		latestEvaluation?: EvaluationWithScores | null;
	})[];
};
