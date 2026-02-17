import { Chat } from '@ai-sdk/svelte';
import { DefaultChatTransport, type UIMessage } from 'ai';
import type { Conversation, ConversationWithMessages, Message } from '$lib/types/database';
import type { ModelOption } from '$lib/types/models';
import { safeRequestJson, formatErrorForUi } from '$lib/utils/apiClient';

export type PaneId = 1 | 2;

export interface MessageMetadata {
	inputTokens?: number;
	outputTokens?: number;
	ttftMs?: number;
	totalLatencyMs?: number;
	startTime?: number;
	isError?: boolean;
}

type ChatMessage = UIMessage<MessageMetadata>;

let availableModels = $state<ModelOption[]>([]);
const selectedModels = $state<Record<PaneId, string>>({ 1: '', 2: '' });
let inputValue = $state('');
const lockedPanes = $state<Record<PaneId, boolean>>({ 1: false, 2: false });
const lockedModelNames = $state<Record<PaneId, string>>({ 1: '', 2: '' });

// Chat instances for each pane
const chatInstances = $state<Record<PaneId, Chat<ChatMessage> | null>>({ 1: null, 2: null });

const paneErrors = $state<Record<PaneId, string | null>>({ 1: null, 2: null });
let globalError = $state<string | null>(null);
let streamingStopped = false;

function generateLocalId(): string {
	try {
		return crypto.randomUUID();
	} catch {
		return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
	}
}

function extractTextFromMessage(message: ChatMessage): string {
	return (
		message.parts
			?.filter((p): p is { type: 'text'; text: string } => p.type === 'text')
			.map((p) => p.text)
			.join('') ?? ''
	);
}

function extractApiErrorMessage(raw: string): string | null {
	const trimmed = raw.trim();
	const candidates: string[] = [trimmed];

	const start = trimmed.indexOf('{');
	const end = trimmed.lastIndexOf('}');
	if (start !== -1 && end !== -1 && end > start) {
		candidates.push(trimmed.slice(start, end + 1));
	}

	for (const candidate of candidates) {
		try {
			const parsed: unknown = JSON.parse(candidate);
			if (!parsed || typeof parsed !== 'object') continue;
			const asAny = parsed as { ok?: unknown; error?: unknown; message?: unknown };
			if (asAny.ok === false && asAny.error && typeof asAny.error === 'object') {
				const err = asAny.error as { message?: unknown };
				if (typeof err.message === 'string' && err.message.trim()) return err.message;
			}
			if (typeof asAny.message === 'string' && asAny.message.trim()) return asAny.message;
		} catch {
			// ignore
		}
	}

	return null;
}

function formatModelErrorForUi(modelId: string, error: unknown): string {
	const raw = formatErrorForUi(error);
	const extracted = extractApiErrorMessage(raw);
	const base = extracted ?? raw;

	if (
		modelId.startsWith('ollama:') &&
		(/fetch failed/i.test(base) || /ECONNREFUSED/i.test(base) || /network error/i.test(base))
	) {
		return 'Ollama is not running. Start it (e.g. `ollama serve`) and try again.';
	}

	return base;
}

function showPaneErrorAsMessage(paneId: PaneId, text: string): void {
	const chat = chatInstances[paneId];
	if (!chat) return;

	const next: ChatMessage = {
		id: generateLocalId(),
		role: 'assistant',
		parts: [{ type: 'text', text }],
		metadata: { isError: true, totalLatencyMs: 0 }
	};

	const existing = chat.messages;
	const last = existing[existing.length - 1];

	if (last && last.role === 'assistant') {
		const lastText = extractTextFromMessage(last).trim();
		if (!lastText) {
			chat.messages = [...existing.slice(0, -1), { ...next, id: last.id }];
			return;
		}
	}

	chat.messages = [...existing, next];
}

export function getPaneError(paneId: PaneId): string | null {
	return paneErrors[paneId] ?? null;
}

export function getGlobalError(): string | null {
	return globalError;
}

function clearErrors(): void {
	paneErrors[1] = null;
	paneErrors[2] = null;
	globalError = null;
}

export function getAvailableModels(): ModelOption[] {
	return availableModels;
}

export function setAvailableModels(models: ModelOption[]): void {
	availableModels = models;

	// Reset selections whose model no longer exists in the new list
	for (const paneId of [1, 2] as PaneId[]) {
		const current = selectedModels[paneId];
		if (current && !models.some((m) => m.id === current)) {
			selectedModels[paneId] = '';
		}
	}

	initializePane(1, models);
	initializePane(2, models);
}

export function getSelectedModel(paneId: PaneId): ModelOption | null {
	if (availableModels.length === 0) return null;
	const modelId = selectedModels[paneId] ?? availableModels[0]?.id;
	return availableModels.find((m) => m.id === modelId) ?? availableModels[0];
}

export function setSelectedModel(paneId: PaneId, modelId: string): void {
	selectedModels[paneId] = modelId;

	// Recreate chat instance with new model
	createChatInstance(paneId);
}

export function isPaneLocked(paneId: PaneId): boolean {
	return lockedPanes[paneId] ?? false;
}

export function getLockedModelName(paneId: PaneId): string | null {
	return lockedModelNames[paneId] || null;
}

export function getModelError(paneId: PaneId): string | null {
	const otherPaneId: PaneId = paneId === 1 ? 2 : 1;
	const currentModel = getSelectedModel(paneId);
	const otherModel = getSelectedModel(otherPaneId);

	if (!currentModel || !otherModel) return null;
	if (currentModel.id !== otherModel.id) return null;

	return 'Cannot compare against the same model';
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
		}),
		onError: (e) => {
			const text = formatModelErrorForUi(modelId, e);
			paneErrors[paneId] = null;
			showPaneErrorAsMessage(paneId, text);
		}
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
	clearErrors();

	inputValue = '';

	// Lock panes with model names on first message
	for (const paneId of [1, 2] as PaneId[]) {
		if (!lockedPanes[paneId]) {
			const model = getSelectedModel(paneId);
			if (model) {
				lockedPanes[paneId] = true;
				lockedModelNames[paneId] = model.name;
			}
		}
	}

	// Stream both panes first — saving is deferred until both succeed
	const promises: Promise<void>[] = [];
	let anyPaneErrored = false;
	streamingStopped = false;

	for (const paneId of [1, 2] as PaneId[]) {
		const modelId = selectedModels[paneId];
		if (!modelId) continue;

		const existingMessages = chatInstances[paneId]?.messages ?? [];
		chatInstances[paneId] = new Chat<ChatMessage>({
			transport: new DefaultChatTransport({
				api: '/api/chat',
				body: { modelId }
			}),
			messages: existingMessages,
			onError: (e) => {
				anyPaneErrored = true;
				const errText = formatModelErrorForUi(modelId, e);
				paneErrors[paneId] = null;
				showPaneErrorAsMessage(paneId, errText);
			}
		});

		promises.push(chatInstances[paneId]!.sendMessage({ text }));
	}

	await Promise.all(promises);

	// If any pane errored or user stopped the stream, don't persist anything
	if (anyPaneErrored || streamingStopped) return;

	// Create conversation if none exists
	if (!currentConversationId) {
		const created = await safeRequestJson<Conversation>('/api/conversations', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({})
		});
		if (created.ok) {
			currentConversationId = created.data.id;
			conversations = [created.data, ...conversations];
		} else {
			globalError = `Conversation not saved: ${formatErrorForUi(created.error)}`;
			return;
		}
	}

	// Save user message
	let userMessageId: string | null = null;
	const saved = await safeRequestJson<Message>(
		`/api/conversations/${currentConversationId}/messages`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ content: text })
		}
	);
	if (saved.ok) {
		userMessageId = saved.data.id;
		fetchConversations();
	} else {
		globalError = `Message not saved: ${formatErrorForUi(saved.error)}`;
		return;
	}

	// Save both responses
	const responses: {
		modelId: string;
		content: string;
		inputTokens?: number | null;
		outputTokens?: number | null;
		ttftMs?: number | null;
		totalLatencyMs?: number | null;
		finishReason?: string | null;
	}[] = [];

	for (const paneId of [1, 2] as PaneId[]) {
		const modelId = selectedModels[paneId];
		if (!modelId) continue;

		const msgs = chatInstances[paneId]?.messages ?? [];
		const lastMsg = msgs[msgs.length - 1];
		if (!lastMsg || lastMsg.role !== 'assistant') continue;

		const content = extractTextFromMessage(lastMsg);
		const meta = lastMsg.metadata;

		responses.push({
			modelId,
			content,
			inputTokens: meta?.inputTokens ?? null,
			outputTokens: meta?.outputTokens ?? null,
			ttftMs: meta?.ttftMs ?? null,
			totalLatencyMs: meta?.totalLatencyMs ?? null
		});
	}

	if (responses.length > 0) {
		const saveResult = await safeRequestJson(
			`/api/conversations/${currentConversationId}/messages/${userMessageId}/responses`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ responses })
			}
		);
		if (!saveResult.ok) {
			globalError = `Responses not saved: ${formatErrorForUi(saveResult.error)}`;
		}
	}
}

export function stopStreaming(paneId: PaneId): void {
	chatInstances[paneId]?.stop();
}

export function stopAllStreaming(): void {
	streamingStopped = true;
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
	lockedPanes[1] = false;
	lockedPanes[2] = false;
	lockedModelNames[1] = '';
	lockedModelNames[2] = '';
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
	const result = await safeRequestJson<Conversation[]>('/api/conversations');
	if (result.ok) {
		conversations = result.data.filter((c) => c && c.id);
		return;
	}
	globalError = `Failed to load conversations: ${formatErrorForUi(result.error)}`;
}

export async function loadConversation(id: string): Promise<void> {
	clearErrors();
	const result = await safeRequestJson<ConversationWithMessages>(`/api/conversations/${id}`);
	if (!result.ok) {
		globalError = `Failed to load conversation: ${formatErrorForUi(result.error)}`;
		return;
	}

	try {
		const conversation = result.data;
		currentConversationId = id;

		// Unlock all panes before loading
		lockedPanes[1] = false;
		lockedPanes[2] = false;
		lockedModelNames[1] = '';
		lockedModelNames[2] = '';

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

					// Lock pane with model name from assistant response
					if (!lockedPanes[paneId]) {
						lockedPanes[paneId] = true;
						lockedModelNames[paneId] = assistantResponse.modelName;
					}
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
				messages: hydratedMessages,
				onError: (e) => {
					const text = formatModelErrorForUi(modelId, e);
					paneErrors[paneId] = null;
					showPaneErrorAsMessage(paneId, text);
				}
			});
		}
	} catch (e) {
		globalError = `Failed to hydrate conversation: ${formatErrorForUi(e)}`;
	}
}

export async function deleteConversation(id: string): Promise<void> {
	clearErrors();
	const result = await safeRequestJson<void>(`/api/conversations/${id}`, { method: 'DELETE' });
	if (!result.ok) {
		globalError = `Failed to delete conversation: ${formatErrorForUi(result.error)}`;
		return;
	}
	conversations = conversations.filter((c) => c.id !== id);
	if (currentConversationId === id) {
		stopAllStreaming();
		startNewChat();
	}
}
