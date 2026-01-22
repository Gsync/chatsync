export interface Message {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	timestamp: Date;
}

export type ModelId = 'left' | 'right';

export interface ModelConfig {
	id: ModelId;
	name: string;
}

export const models: Record<ModelId, ModelConfig> = {
	left: { id: 'left', name: 'GPT-4' },
	right: { id: 'right', name: 'Claude' }
};

let messagesLeft = $state<Message[]>([]);
let messagesRight = $state<Message[]>([]);
let inputValue = $state('');
let isLoadingLeft = $state(false);
let isLoadingRight = $state(false);

export function getMessages(modelId: ModelId) {
	return modelId === 'left' ? messagesLeft : messagesRight;
}

export function getInputValue() {
	return inputValue;
}

export function setInputValue(value: string) {
	inputValue = value;
}

export function getIsLoading(modelId: ModelId) {
	return modelId === 'left' ? isLoadingLeft : isLoadingRight;
}

export function getIsAnyLoading() {
	return isLoadingLeft || isLoadingRight;
}

function addMessage(modelId: ModelId, message: Omit<Message, 'id' | 'timestamp'>) {
	const newMessage = {
		...message,
		id: crypto.randomUUID(),
		timestamp: new Date()
	};
	if (modelId === 'left') {
		messagesLeft.push(newMessage);
	} else {
		messagesRight.push(newMessage);
	}
}

export function clearMessages() {
	messagesLeft = [];
	messagesRight = [];
}

export async function sendMessage() {
	if (!inputValue.trim() || isLoadingLeft || isLoadingRight) return;

	const userMessage = inputValue.trim();
	inputValue = '';

	// Add user message to both
	addMessage('left', { role: 'user', content: userMessage });
	addMessage('right', { role: 'user', content: userMessage });

	isLoadingLeft = true;
	isLoadingRight = true;

	// Simulate different response times for each model
	setTimeout(() => {
		addMessage('left', {
			role: 'assistant',
			content: `[${models.left.name}] Response to: "${userMessage}"`
		});
		isLoadingLeft = false;
	}, 1500 + Math.random() * 1000);

	setTimeout(() => {
		addMessage('right', {
			role: 'assistant',
			content: `[${models.right.name}] Response to: "${userMessage}"`
		});
		isLoadingRight = false;
	}, 1800 + Math.random() * 1200);
}
