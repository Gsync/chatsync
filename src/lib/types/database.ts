import type {
	projects,
	conversations,
	prompts,
	datasets,
	testCases,
	runs,
	runResults,
	messages,
	assistantResponses,
	evaluations,
	evaluationScores,
	userPreferences,
	ContentBlock,
	OriginalExchange,
	RubricCriterion,
	CriterionScore,
	RankingEntry
} from '$lib/server/db/schema';
import type { UsedPrompt } from '$lib/utils/scenario';

// Inferred types from schema
export type Project = typeof projects.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
// The chat list leaves out system prompts, which can be long.
export type ConversationSummary = Omit<Conversation, 'systemPrompt'>;
export type Prompt = typeof prompts.$inferSelect;
export type Dataset = typeof datasets.$inferSelect;
export type DatasetSummary = Dataset & { testCaseCount: number };
export type TestCase = typeof testCases.$inferSelect;
// Lists leave out the values, prompt texts and reply, which are private and can be long.
export type TestCaseSummary = Pick<
	TestCase,
	'id' | 'datasetId' | 'name' | 'note' | 'createdAt' | 'updatedAt'
> & {
	variableNames: string[];
	messageKind: 'plain' | 'template' | 'none';
	// The variables of its own template.
	templateNames: string[];
};
export type SavedTestCase = { testCase: TestCaseSummary; dataset: Dataset };
export type Run = typeof runs.$inferSelect;
export type RunResult = typeof runResults.$inferSelect;
export type ResultDetails = RunResult & { prompt: UsedPrompt };
export type RunSummary = Pick<
	Run,
	| 'id'
	| 'projectId'
	| 'promptName'
	| 'datasetName'
	| 'provider'
	| 'modelId'
	| 'modelName'
	| 'temperature'
	| 'status'
	| 'errorCause'
	| 'startedAt'
	| 'endedAt'
> & { total: number; finished: number; errors: number };
// Like the test case list, without texts.
export type ResultSummary = Pick<
	RunResult,
	| 'id'
	| 'name'
	| 'status'
	| 'errorCause'
	| 'finishReason'
	| 'startedAt'
	| 'totalLatencyMs'
	| 'inputTokens'
	| 'outputTokens'
> & { isEmpty: boolean };
export type RunDetails = RunSummary &
	Pick<Run, 'datasetId' | 'errorMessage'> & { results: ResultSummary[] };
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
export type { ContentBlock, OriginalExchange, RubricCriterion, CriterionScore, RankingEntry };

// Evaluation with scores (full result for a run)
export type EvaluationWithScores = Evaluation & {
	scores: (EvaluationScore & {
		assistantResponse?: Pick<AssistantResponse, 'modelName' | 'createdAt'> &
			Partial<
				Pick<
					AssistantResponse,
					'modelId' | 'provider' | 'ttftMs' | 'totalLatencyMs' | 'outputTokens'
				>
			>;
	})[];
};

export type ReplyPayload = {
	modelId: string;
	content: string;
	inputTokens?: number | null;
	outputTokens?: number | null;
	ttftMs?: number | null;
	totalLatencyMs?: number | null;
	finishReason?: string | null;
};

export type SavedTurn = Message & { assistantResponses: AssistantResponse[] };

// Composite types for queries
export type ConversationWithMessages = ConversationSummary & {
	systemPrompt: string;
	messages: SavedTurn[];
	latestEvaluation: EvaluationWithScores | null;
};
