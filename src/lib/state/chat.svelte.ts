export interface Message {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	timestamp: Date;
	isStreaming?: boolean;
}

export type PaneId = number;

export interface ModelOption {
	id: string;
	name: string;
	provider: 'ollama' | 'deepseek';
}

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
		timestamp: new Date()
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
export function startStreaming(paneId: PaneId): { messageId: string; abortController: AbortController } {
	const abortController = new AbortController();
	abortControllers[paneId] = abortController;
	isLoading[paneId] = true;

	const messageId = crypto.randomUUID();
	if (!messages[paneId]) messages[paneId] = [];
	messages[paneId].push({
		id: messageId,
		role: 'assistant',
		content: '',
		timestamp: new Date(),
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

async function streamToPane(paneId: PaneId) {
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

	try {
		const response = await fetch('/api/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				modelId: model.id,
				messages: chatHistory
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
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			const chunk = decoder.decode(value, { stream: true });
			appendStreamContent(paneId, messageId, chunk);
		}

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

	// Add user message to all panes
	for (const paneId of paneIds) {
		addMessage(paneId, { role: 'user', content: userMessage });
	}

	// Start concurrent streaming to all panes
	await Promise.all(paneIds.map((paneId) => streamToPane(paneId)));
}
