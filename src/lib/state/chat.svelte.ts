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

export function initializePane(paneId: PaneId, modelId?: string) {
	if (!(paneId in messages)) messages[paneId] = [];
	if (!(paneId in isLoading)) isLoading[paneId] = false;
	if (!(paneId in selectedModels))
		selectedModels[paneId] = modelId ?? availableModels[0]?.id ?? '';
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
	selectedModels[paneId] = modelId;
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
