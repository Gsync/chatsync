export interface Message {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	timestamp: Date;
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

let selectedModels = $state<Record<PaneId, string>>({});
let messages = $state<Record<PaneId, Message[]>>({});
let isLoading = $state<Record<PaneId, boolean>>({});
let modelError = $state<Record<PaneId, string | null>>({});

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

export async function sendMessage() {
	if (!inputValue.trim() || getIsAnyLoading()) return;

	const userMessage = inputValue.trim();
	inputValue = '';

	const paneIds = Object.keys(messages).map(Number);

	// Add user message to all panes
	for (const paneId of paneIds) {
		addMessage(paneId, { role: 'user', content: userMessage });
		isLoading[paneId] = true;
	}

	// Simulate different response times for each model
	for (const paneId of paneIds) {
		const model = getSelectedModel(paneId);
		const delay = 1500 + Math.random() * 1000 + paneId * 300;

		setTimeout(() => {
			addMessage(paneId, {
				role: 'assistant',
				content: `[${model?.name ?? 'Unknown'}] Response to: "${userMessage}"`
			});
			isLoading[paneId] = false;
		}, delay);
	}
}
