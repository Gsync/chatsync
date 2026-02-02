import { Chat } from '@ai-sdk/svelte';
import { DefaultChatTransport, type UIMessage } from 'ai';
import type { Conversation, ConversationWithMessages } from '$lib/types/database';

export type PaneId = 1 | 2;

export interface ModelOption {
	id: string;
	name: string;
	provider: 'ollama' | 'deepseek';
}

export interface MessageMetadata {
	inputTokens?: number;
	outputTokens?: number;
	ttftMs?: number;
	totalLatencyMs?: number;
	startTime?: number;
}

type ChatMessage = UIMessage<MessageMetadata>;

let availableModels = $state<ModelOption[]>([]);
const selectedModels = $state<Record<PaneId, string>>({ 1: '', 2: '' });
const modelError = $state<Record<PaneId, string | null>>({ 1: null, 2: null });
let inputValue = $state('');

// Chat instances for each pane
const chatInstances = $state<Record<PaneId, Chat<ChatMessage> | null>>({ 1: null, 2: null });

export function getAvailableModels(): ModelOption[] {
	return availableModels;
}

export function setAvailableModels(models: ModelOption[]): void {
	availableModels = models;
}

export function getSelectedModel(paneId: PaneId): ModelOption | null {
	if (availableModels.length === 0) return null;
	const modelId = selectedModels[paneId] ?? availableModels[0]?.id;
	return availableModels.find((m) => m.id === modelId) ?? availableModels[0];
}

export function setSelectedModel(paneId: PaneId, modelId: string): void {
	const otherPaneId: PaneId = paneId === 1 ? 2 : 1;

	if (selectedModels[otherPaneId] === modelId) {
		modelError[paneId] = 'Cannot compare against the same model';
		return;
	}

	modelError[paneId] = null;
	modelError[otherPaneId] = null;
	selectedModels[paneId] = modelId;

	// Recreate chat instance with new model
	createChatInstance(paneId);
}

export function getModelError(paneId: PaneId): string | null {
	return modelError[paneId];
}

export function getInputValue(): string {
	return inputValue;
}

export function setInputValue(value: string): void {
	inputValue = value;
}

export function initializePane(paneId: PaneId, models: ModelOption[] = availableModels): void {
	const defaultModel = models[paneId - 1]?.id ?? models[0]?.id ?? '';
	if (!selectedModels[paneId] || selectedModels[paneId] === '') {
		selectedModels[paneId] = defaultModel;
	}
	createChatInstance(paneId);
}

function createChatInstance(paneId: PaneId): void {
	const modelId = selectedModels[paneId];
	if (!modelId) return;

	chatInstances[paneId] = new Chat<ChatMessage>({
		transport: new DefaultChatTransport({
			api: '/api/chat',
			body: { modelId }
		})
	});
}

export function getChatInstance(paneId: PaneId): Chat<ChatMessage> | null {
	return chatInstances[paneId];
}

export function getMessages(paneId: PaneId): ChatMessage[] {
	return chatInstances[paneId]?.messages ?? [];
}

export function getIsLoading(paneId: PaneId): boolean {
	return (
		chatInstances[paneId]?.status === 'streaming' || chatInstances[paneId]?.status === 'submitted'
	);
}

export function getIsAnyLoading(): boolean {
	return getIsLoading(1) || getIsLoading(2);
}

export async function sendMessage(): Promise<void> {
	const text = inputValue.trim();
	if (!text || getIsAnyLoading()) return;

	inputValue = '';

	// Create conversation if none exists
	if (!currentConversationId) {
		try {
			const response = await fetch('/api/conversations', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({})
			});
			if (response.ok) {
				const conversation = await response.json();
				currentConversationId = conversation.id;
				conversations = [conversation, ...conversations];
			}
		} catch {
			// Continue without persistence
		}
	}

	// Save user message to DB
	let userMessageId: string | null = null;
	if (currentConversationId) {
		try {
			const response = await fetch(`/api/conversations/${currentConversationId}/messages`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ content: text })
			});
			if (response.ok) {
				const savedMessage = await response.json();
				userMessageId = savedMessage.id;
				// Refresh conversations to get updated title
				fetchConversations();
			} else {
				console.error('[sendMessage] Failed to save message:', await response.text());
			}
		} catch (e) {
			console.error('[sendMessage] Error saving message:', e);
		}
	}

	// Send to both panes simultaneously
	const promises: Promise<void>[] = [];

	for (const paneId of [1, 2] as PaneId[]) {
		const modelId = selectedModels[paneId];
		if (!modelId) continue;

		// Recreate chat instance with conversation context
		const existingMessages = chatInstances[paneId]?.messages ?? [];
		chatInstances[paneId] = new Chat<ChatMessage>({
			transport: new DefaultChatTransport({
				api: '/api/chat',
				body: {
					modelId,
					conversationId: currentConversationId ?? '',
					userMessageId: userMessageId ?? ''
				}
			}),
			messages: existingMessages
		});

		promises.push(chatInstances[paneId]!.sendMessage({ text }));
	}

	await Promise.all(promises);
}

export function stopStreaming(paneId: PaneId): void {
	chatInstances[paneId]?.stop();
}

export function stopAllStreaming(): void {
	chatInstances[1]?.stop();
	chatInstances[2]?.stop();
}

export function clearMessages(): void {
	if (chatInstances[1]) chatInstances[1].messages = [];
	if (chatInstances[2]) chatInstances[2].messages = [];
}

export function startNewChat(): void {
	currentConversationId = null;
	clearMessages();
}

// Conversation state
let currentConversationId = $state<string | null>(null);
let conversations = $state<Conversation[]>([]);

export function getCurrentConversationId(): string | null {
	return currentConversationId;
}

export function getConversations(): Conversation[] {
	return conversations;
}

export function setConversations(convs: Conversation[]): void {
	conversations = convs;
}

export async function fetchConversations(): Promise<void> {
	try {
		const response = await fetch('/api/conversations');
		if (response.ok) {
			const data = await response.json();
			if (Array.isArray(data)) {
				conversations = data.filter((c) => c && c.id);
			}
		}
	} catch {
		// Silently fail
	}
}

export async function loadConversation(id: string): Promise<void> {
	try {
		const response = await fetch(`/api/conversations/${id}`);
		if (!response.ok) return;

		const conversation: ConversationWithMessages = await response.json();
		currentConversationId = id;

		// Hydrate messages into chat instances for each pane
		for (const paneId of [1, 2] as PaneId[]) {
			const modelId = selectedModels[paneId];
			if (!modelId) continue;

			const hydratedMessages: ChatMessage[] = [];

			for (const msg of conversation.messages) {
				// Extract text from content blocks
				const textContent = msg.content
					.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
					.map((block) => block.text)
					.join('\n');

				// Add user message
				hydratedMessages.push({
					id: msg.id,
					role: 'user',
					parts: [{ type: 'text', text: textContent }]
				});

				// Find assistant response - prefer matching model, fall back to index-based
				let assistantResponse = msg.assistantResponses.find((r) => r.modelId === modelId);
				if (!assistantResponse && msg.assistantResponses.length > 0) {
					// Fall back: pane 1 gets first response, pane 2 gets second (or first if only one)
					const idx = paneId === 1 ? 0 : Math.min(1, msg.assistantResponses.length - 1);
					assistantResponse = msg.assistantResponses[idx];
				}

				if (assistantResponse) {
					const responseText = assistantResponse.content
						.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
						.map((block) => block.text)
						.join('\n');

					hydratedMessages.push({
						id: assistantResponse.id,
						role: 'assistant',
						parts: [{ type: 'text', text: responseText }],
						metadata: {
							inputTokens: assistantResponse.inputTokens ?? undefined,
							outputTokens: assistantResponse.outputTokens ?? undefined,
							ttftMs: assistantResponse.ttftMs ?? undefined,
							totalLatencyMs: assistantResponse.totalLatencyMs ?? undefined
						}
					});
				}
			}

			// Create new chat instance with hydrated messages
			chatInstances[paneId] = new Chat<ChatMessage>({
				transport: new DefaultChatTransport({
					api: '/api/chat',
					body: {
						modelId,
						conversationId: id
					}
				}),
				messages: hydratedMessages
			});
		}
	} catch {
		// Silently fail
	}
}

export async function deleteConversation(id: string): Promise<void> {
	await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
	conversations = conversations.filter((c) => c.id !== id);
	if (currentConversationId === id) {
		startNewChat();
	}
}
