import { Chat } from '@ai-sdk/svelte';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { SvelteSet } from 'svelte/reactivity';
import type { Conversation, ConversationWithMessages, Message } from '$lib/types/database';
import type { ModelOption } from '$lib/types/models';
import { safeRequestJson, formatErrorForUi } from '$lib/utils/apiClient';

export type PaneId = 1 | 2 | 3;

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
const selectedModels = $state<Record<PaneId, string>>({ 1: '', 2: '', 3: '' });
let inputValue = $state('');
const lockedPanes = $state<Record<PaneId, boolean>>({ 1: false, 2: false, 3: false });
const lockedModelNames = $state<Record<PaneId, string>>({ 1: '', 2: '', 3: '' });

// Chat instances for each pane
const chatInstances = $state<Record<PaneId, Chat<ChatMessage> | null>>({
	1: null,
	2: null,
	3: null
});

const paneErrors = $state<Record<PaneId, string | null>>({ 1: null, 2: null, 3: null });
let globalError = $state<string | null>(null);
let streamingStopped = false;

let thirdPaneActive = $state(false);

export function getActivePaneIds(): PaneId[] {
	return thirdPaneActive ? [1, 2, 3] : [1, 2];
}

export function isThirdPaneActive(): boolean {
	return thirdPaneActive;
}

export function setThirdPaneActive(active: boolean): void {
	thirdPaneActive = active;
	if (active) {
		initializePane(3, availableModels);
	} else {
		chatInstances[3]?.stop();
		selectedModels[3] = '';
		chatInstances[3] = null;
		paneErrors[3] = null;
		lockedPanes[3] = false;
		lockedModelNames[3] = '';
	}
}

export function canToggleThirdPane(): boolean {
	for (const paneId of getActivePaneIds()) {
		if (lockedPanes[paneId]) return false;
	}
	return true;
}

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

	if (
		modelId.startsWith('lmstudio:') &&
		(/fetch failed/i.test(base) || /ECONNREFUSED/i.test(base) || /network error/i.test(base))
	) {
		return 'LM Studio is not running. Start it and load a model, then try again.';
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
	paneErrors[3] = null;
	globalError = null;
}

export function getAvailableModels(): ModelOption[] {
	return availableModels;
}

export function setAvailableModels(models: ModelOption[]): void {
	availableModels = models;

	for (const paneId of getActivePaneIds()) {
		const current = selectedModels[paneId];
		if (current && !models.some((m) => m.id === current)) {
			selectedModels[paneId] = '';
		}
	}

	initializePane(1, models);
	initializePane(2, models);
	if (thirdPaneActive) {
		initializePane(3, models);
	}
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
	const currentModel = getSelectedModel(paneId);
	if (!currentModel) return null;

	for (const otherPaneId of getActivePaneIds()) {
		if (otherPaneId === paneId) continue;
		const otherModel = getSelectedModel(otherPaneId);
		if (otherModel && currentModel.id === otherModel.id) {
			return 'Cannot compare against the same model';
		}
	}

	return null;
}

export function hasAnyModelError(): boolean {
	for (const paneId of getActivePaneIds()) {
		if (getModelError(paneId) !== null) return true;
	}
	return false;
}

export function getInputValue(): string {
	return inputValue;
}

export function setInputValue(value: string): void {
	inputValue = value;
}

export function initializePane(paneId: PaneId, models: ModelOption[] = availableModels): void {
	if (!selectedModels[paneId] || selectedModels[paneId] === '') {
		// For pane 3, pick a model not already selected in panes 1 and 2
		if (paneId === 3) {
			const usedIds = new SvelteSet([selectedModels[1], selectedModels[2]]);
			const available = models.find((m) => !usedIds.has(m.id));
			selectedModels[paneId] = available?.id ?? '';
		} else {
			const defaultModel = models[paneId - 1]?.id ?? models[0]?.id ?? '';
			selectedModels[paneId] = defaultModel;
		}
	}
	// Only create a fresh Chat if there isn't one already (avoid overwriting hydrated instances)
	if (!chatInstances[paneId]) {
		createChatInstance(paneId);
	}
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
	return getActivePaneIds().some((id) => getIsLoading(id));
}

export async function sendMessage(): Promise<void> {
	const text = inputValue.trim();
	if (!text || getIsAnyLoading()) return;
	clearErrors();

	inputValue = '';

	const activePanes = getActivePaneIds();

	// Lock panes with model names on first message
	for (const paneId of activePanes) {
		if (!lockedPanes[paneId]) {
			const model = getSelectedModel(paneId);
			if (model) {
				lockedPanes[paneId] = true;
				lockedModelNames[paneId] = model.name;
			}
		}
	}

	// Stream all panes — saving is deferred until all succeed
	const promises: Promise<void>[] = [];
	let anyPaneErrored = false;
	streamingStopped = false;

	for (const paneId of activePanes) {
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

	// Save all responses
	const responses: {
		modelId: string;
		content: string;
		inputTokens?: number | null;
		outputTokens?: number | null;
		ttftMs?: number | null;
		totalLatencyMs?: number | null;
		finishReason?: string | null;
	}[] = [];

	for (const paneId of activePanes) {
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
	for (const paneId of getActivePaneIds()) {
		chatInstances[paneId]?.stop();
	}
}

export function clearMessages(): void {
	for (const paneId of getActivePaneIds()) {
		if (chatInstances[paneId]) chatInstances[paneId]!.messages = [];
	}
}

export function startNewChat(): void {
	currentConversationId = null;
	// Clear all panes including 3
	for (const paneId of [1, 2, 3] as PaneId[]) {
		if (chatInstances[paneId]) chatInstances[paneId]!.messages = [];
		lockedPanes[paneId] = false;
		lockedModelNames[paneId] = '';
	}
	thirdPaneActive = false;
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
		for (const paneId of [1, 2, 3] as PaneId[]) {
			lockedPanes[paneId] = false;
			lockedModelNames[paneId] = '';
		}

		// Infer pane count from first message's response count
		const firstMsg = conversation.messages[0];
		const responseCount = firstMsg?.assistantResponses?.length ?? 2;
		if (responseCount >= 3) {
			thirdPaneActive = true;
		} else {
			thirdPaneActive = false;
		}

		const panesToHydrate = getActivePaneIds();

		// Set selectedModels from the conversation's actual model IDs before hydrating
		if (firstMsg?.assistantResponses?.length) {
			for (const paneId of panesToHydrate) {
				const paneIdx = paneId - 1;
				if (paneIdx < firstMsg.assistantResponses.length) {
					selectedModels[paneId] = firstMsg.assistantResponses[paneIdx].modelId;
				}
			}
		}

		// Hydrate messages into chat instances for each pane
		for (const paneId of panesToHydrate) {
			const modelId = selectedModels[paneId];
			if (!modelId) continue;

			const paneIdx = paneId - 1;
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

				// Find assistant response - match by model ID, then by pane index
				let assistantResponse = msg.assistantResponses.find((r) => r.modelId === modelId);
				if (!assistantResponse && paneIdx < msg.assistantResponses.length) {
					assistantResponse = msg.assistantResponses[paneIdx];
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
	stopAllStreaming();
	startNewChat();
}
