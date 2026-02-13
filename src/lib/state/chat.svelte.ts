import type { Conversation, ConversationWithMessages } from '$lib/types/database';
import type { ModelOption } from '$lib/types/models';
import { SvelteDate } from 'svelte/reactivity';
import { safeRequestJson, formatErrorForUi } from '$lib/utils/apiClient';

export interface MessageMetadata {
	inputTokens?: number;
	outputTokens?: number;
	ttftMs?: number;
	totalLatencyMs?: number;
}

export interface Message {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	timestamp: Date;
	isStreaming?: boolean;
	metadata?: MessageMetadata;
}

export type PaneId = number;

let availableModels = $state<ModelOption[]>([]);

export function getAvailableModels(): ModelOption[] {
	return availableModels;
}

export function setAvailableModels(models: ModelOption[]): void {
	availableModels = models;
}

const selectedModels = $state<Record<PaneId, string>>({});
const messages = $state<Record<PaneId, Message[]>>({});
const isLoading = $state<Record<PaneId, boolean>>({});
const modelError = $state<Record<PaneId, string | null>>({});
const abortControllers: Record<PaneId, AbortController | null> = {};
const lockedPanes = $state<Record<PaneId, boolean>>({});
const lockedModelNames = $state<Record<PaneId, string>>({});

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
	}
}

export async function createConversation(): Promise<string> {
	const result = await safeRequestJson<Conversation>('/api/conversations', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({})
	});
	if (!result.ok) throw new Error(formatErrorForUi(result.error));
	currentConversationId = result.data.id;
	conversations = [result.data, ...conversations];
	return result.data.id;
}

export async function loadConversation(id: string): Promise<void> {
	const result = await safeRequestJson<ConversationWithMessages>(`/api/conversations/${id}`);
	if (!result.ok) return;

	const conversation = result.data;
	currentConversationId = id;

	// Clear all pane messages and unlock all panes
	for (const paneId of Object.keys(messages).map(Number)) {
		messages[paneId] = [];
		lockedPanes[paneId] = false;
		lockedModelNames[paneId] = '';
	}

	// Hydrate messages from conversation
	for (const msg of conversation.messages) {
		const content = msg.content
			.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
			.map((block) => block.text)
			.join('\n');

		// Add user message to all panes
		for (const paneId of Object.keys(messages).map(Number)) {
			messages[paneId].push({
				id: msg.id,
				role: 'user',
				content,
				timestamp: new SvelteDate(msg.createdAt)
			});
		}

		// Add assistant responses - match by model to pane
		for (const assistantResponse of msg.assistantResponses) {
			const responseContent = assistantResponse.content
				.filter((block): block is { type: 'text'; text: string } => block.type === 'text')
				.map((block) => block.text)
				.join('\n');

			// Find the pane with matching model
			for (const paneId of Object.keys(messages).map(Number)) {
				const paneModelId = selectedModels[paneId];
				if (paneModelId === assistantResponse.modelId) {
					messages[paneId].push({
						id: assistantResponse.id,
						role: 'assistant',
						content: responseContent,
						timestamp: new SvelteDate(assistantResponse.createdAt)
					});

					// Lock pane with model name from assistant response
					if (!lockedPanes[paneId]) {
						lockedPanes[paneId] = true;
						lockedModelNames[paneId] = assistantResponse.modelName;
					}
				}
			}
		}
	}
}

export async function deleteConversation(id: string): Promise<void> {
	const result = await safeRequestJson<void>(`/api/conversations/${id}`, { method: 'DELETE' });
	if (!result.ok) return;
	conversations = conversations.filter((c) => c.id !== id);
	if (currentConversationId === id) {
		currentConversationId = null;
		for (const paneId of Object.keys(messages).map(Number)) {
			messages[paneId] = [];
		}
	}
}

export function startNewChat(): void {
	currentConversationId = null;
	for (const paneId of Object.keys(messages).map(Number)) {
		messages[paneId] = [];
		lockedPanes[paneId] = false;
		lockedModelNames[paneId] = '';
	}
}

export function initializePane(paneId: PaneId, models: ModelOption[] = availableModels) {
	if (!(paneId in messages)) messages[paneId] = [];
	if (!(paneId in isLoading)) isLoading[paneId] = false;

	const defaultModel = models[paneId]?.id ?? models[0]?.id ?? '';
	if (!selectedModels[paneId] || (selectedModels[paneId] === '' && defaultModel)) {
		selectedModels[paneId] = defaultModel;
	}
}

export function getActivePaneIds(): PaneId[] {
	return Object.keys(messages).map(Number);
}

export function getSelectedModel(paneId: PaneId): ModelOption | null {
	if (availableModels.length === 0) return null;
	const modelId = selectedModels[paneId] ?? availableModels[0]?.id;
	return availableModels.find((m) => m.id === modelId) ?? availableModels[0];
}

export function setSelectedModel(paneId: PaneId, modelId: string) {
	const otherPaneId = Object.keys(selectedModels)
		.map(Number)
		.find((id) => id !== paneId);

	if (otherPaneId !== undefined && selectedModels[otherPaneId] === modelId) {
		modelError[paneId] = 'Cannot compare against the same model';
		return;
	}

	modelError[paneId] = null;
	if (otherPaneId !== undefined) {
		modelError[otherPaneId] = null;
	}
	selectedModels[paneId] = modelId;
}

export function getModelError(paneId: PaneId): string | null {
	return modelError[paneId] ?? null;
}

export function isPaneLocked(paneId: PaneId): boolean {
	return lockedPanes[paneId] ?? false;
}

export function getLockedModelName(paneId: PaneId): string | null {
	return lockedModelNames[paneId] ?? null;
}

let inputValue = $state('');

export function getMessages(paneId: PaneId) {
	return messages[paneId] ?? [];
}

export function getInputValue() {
	return inputValue;
}

export function setInputValue(value: string) {
	inputValue = value;
}

export function getIsLoading(paneId: PaneId) {
	return isLoading[paneId] ?? false;
}

export function getIsAnyLoading() {
	return Object.values(isLoading).some(Boolean);
}

function addMessage(paneId: PaneId, message: Omit<Message, 'id' | 'timestamp'>) {
	const newMessage = {
		...message,
		id: crypto.randomUUID(),
		timestamp: new SvelteDate()
	};
	if (!messages[paneId]) messages[paneId] = [];
	messages[paneId].push(newMessage);
}

export function clearMessages() {
	for (const paneId of Object.keys(messages)) {
		messages[Number(paneId)] = [];
	}
}

// Streaming support functions
export function startStreaming(paneId: PaneId): {
	messageId: string;
	abortController: AbortController;
} {
	const abortController = new AbortController();
	abortControllers[paneId] = abortController;
	isLoading[paneId] = true;

	const messageId = crypto.randomUUID();
	if (!messages[paneId]) messages[paneId] = [];
	messages[paneId].push({
		id: messageId,
		role: 'assistant',
		content: '',
		timestamp: new SvelteDate(),
		isStreaming: true
	});

	return { messageId, abortController };
}

export function appendStreamContent(paneId: PaneId, messageId: string, chunk: string) {
	const paneMessages = messages[paneId];
	if (!paneMessages) return;

	const message = paneMessages.find((m) => m.id === messageId);
	if (message) {
		message.content += chunk;
	}
}

export function setMessageMetadata(paneId: PaneId, messageId: string, metadata: MessageMetadata) {
	const paneMessages = messages[paneId];
	if (!paneMessages) return;

	const message = paneMessages.find((m) => m.id === messageId);
	if (message) {
		message.metadata = { ...message.metadata, ...metadata };
	}
}

export function finishStreaming(paneId: PaneId, messageId: string) {
	const paneMessages = messages[paneId];
	if (paneMessages) {
		const message = paneMessages.find((m) => m.id === messageId);
		if (message) {
			message.isStreaming = false;
		}
	}
	isLoading[paneId] = false;
	abortControllers[paneId] = null;
}

export function abortStream(paneId: PaneId) {
	const controller = abortControllers[paneId];
	if (controller) {
		controller.abort();
		abortControllers[paneId] = null;
	}
	isLoading[paneId] = false;
}

export function abortAllStreams() {
	for (const paneId of Object.keys(abortControllers).map(Number)) {
		abortStream(paneId);
	}
}

export function getAbortController(paneId: PaneId): AbortController | null {
	return abortControllers[paneId] ?? null;
}

// Prepares panes for concurrent streaming: adds user message to all panes, clears input
export function prepareStreamingRequest(): { userMessage: string; paneIds: PaneId[] } | null {
	if (!inputValue.trim() || getIsAnyLoading()) return null;

	const userMessage = inputValue.trim();
	inputValue = '';

	const paneIds = getActivePaneIds();

	for (const paneId of paneIds) {
		addMessage(paneId, { role: 'user', content: userMessage });
	}

	return { userMessage, paneIds };
}

async function streamToPane(paneId: PaneId, userMessageId: string | null) {
	const model = getSelectedModel(paneId);
	if (!model) {
		finishStreaming(paneId, '');
		return;
	}

	const { messageId, abortController } = startStreaming(paneId);

	const paneMessages = messages[paneId] ?? [];
	const chatHistory = paneMessages
		.filter((m) => m.id !== messageId)
		.map((m) => ({ role: m.role, content: m.content }));

	const startTime = Date.now();
	let ttftMs: number | null = null;

	try {
		const response = await fetch('/api/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				modelId: model.id,
				messages: chatHistory,
				conversationId: currentConversationId,
				messageId: userMessageId
			}),
			signal: abortController.signal
		});

		if (!response.ok) {
			const errorText = await response.text();
			appendStreamContent(paneId, messageId, `Error: ${errorText}`);
			finishStreaming(paneId, messageId);
			return;
		}

		const reader = response.body?.getReader();
		if (!reader) {
			appendStreamContent(paneId, messageId, 'Error: No response body');
			finishStreaming(paneId, messageId);
			return;
		}

		const decoder = new TextDecoder();
		let buffer = '';
		let inputTokens: number | undefined;
		let outputTokens: number | undefined;

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;

			buffer += decoder.decode(value, { stream: true });

			// Process complete SSE lines
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';

			for (const line of lines) {
				if (!line.startsWith('data: ')) continue;
				const jsonStr = line.slice(6);
				if (jsonStr === '[DONE]') continue;

				try {
					const event = JSON.parse(jsonStr);

					if (event.type === 'text-delta') {
						// Capture time to first token
						if (ttftMs === null) {
							ttftMs = Date.now() - startTime;
						}
						appendStreamContent(paneId, messageId, event.delta);
					} else if (event.type === 'finish' || event.type === 'message-metadata') {
						// Metadata contains token usage
						const meta = event.messageMetadata;
						if (meta?.inputTokens !== undefined) {
							inputTokens = meta.inputTokens;
						}
						if (meta?.outputTokens !== undefined) {
							outputTokens = meta.outputTokens;
						}
					}
				} catch {
					// Skip malformed lines
				}
			}
		}

		const totalLatencyMs = Date.now() - startTime;

		setMessageMetadata(paneId, messageId, {
			ttftMs: ttftMs ?? undefined,
			totalLatencyMs,
			inputTokens,
			outputTokens
		});

		finishStreaming(paneId, messageId);
	} catch (error) {
		if (error instanceof Error && error.name === 'AbortError') {
			finishStreaming(paneId, messageId);
			return;
		}
		appendStreamContent(paneId, messageId, `Error: ${error}`);
		finishStreaming(paneId, messageId);
	}
}

export async function sendMessage() {
	if (!inputValue.trim() || getIsAnyLoading()) return;

	const userMessage = inputValue.trim();
	inputValue = '';

	const paneIds = Object.keys(messages).map(Number);

	// Create conversation if none exists
	if (!currentConversationId) {
		await createConversation();
	}

	// Lock panes with model names on first message
	for (const paneId of paneIds) {
		if (!lockedPanes[paneId]) {
			const model = getSelectedModel(paneId);
			if (model) {
				lockedPanes[paneId] = true;
				lockedModelNames[paneId] = model.name;
			}
		}
	}

	// Save user message to DB and get messageId
	let userMessageId: string | null = null;
	if (currentConversationId) {
		const saved = await safeRequestJson<{ id: string }>(
			`/api/conversations/${currentConversationId}/messages`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ content: userMessage })
			}
		);
		if (saved.ok) {
			userMessageId = saved.data.id;
			await fetchConversations();
		}
	}

	// Add user message to all panes
	for (const paneId of paneIds) {
		addMessage(paneId, { role: 'user', content: userMessage });
	}

	// Start concurrent streaming to all panes
	await Promise.all(paneIds.map((paneId) => streamToPane(paneId, userMessageId)));
}
