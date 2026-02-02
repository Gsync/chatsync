import { Chat } from '@ai-sdk/svelte';
import { DefaultChatTransport, type UIMessage } from 'ai';
import type { Conversation } from '$lib/types/database';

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
	return chatInstances[paneId]?.status === 'streaming' || chatInstances[paneId]?.status === 'submitted';
}

export function getIsAnyLoading(): boolean {
	return getIsLoading(1) || getIsLoading(2);
}

export async function sendMessage(): Promise<void> {
	const text = inputValue.trim();
	if (!text || getIsAnyLoading()) return;

	inputValue = '';

	// Send to both panes simultaneously
	const promises: Promise<void>[] = [];

	for (const paneId of [1, 2] as PaneId[]) {
		const chat = chatInstances[paneId];
		if (chat) {
			promises.push(chat.sendMessage({ text }));
		}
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
	// TODO: Implement conversation loading with Chat class
	currentConversationId = id;
}

export async function deleteConversation(id: string): Promise<void> {
	await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
	conversations = conversations.filter((c) => c.id !== id);
	if (currentConversationId === id) {
		startNewChat();
	}
}
