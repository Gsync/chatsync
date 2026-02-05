import type {
	conversations,
	messages,
	assistantResponses,
	ContentBlock
} from '$lib/server/db/schema';

// Inferred types from schema
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type AssistantResponse = typeof assistantResponses.$inferSelect;

// Insert types
export type NewConversation = typeof conversations.$inferInsert;
export type NewMessage = typeof messages.$inferInsert;
export type NewAssistantResponse = typeof assistantResponses.$inferInsert;

// Re-export ContentBlock for convenience
export type { ContentBlock };

// Composite types for queries
export type ConversationWithMessages = Conversation & {
	messages: (Message & {
		assistantResponses: AssistantResponse[];
	})[];
};
