export interface ChatHistoryItem {
	id: string;
	title: string;
	preview: string;
	timestamp: Date;
}

export const mockChats: ChatHistoryItem[] = [
	{
		id: '1',
		title: 'React vs Svelte comparison',
		preview: 'Can you compare React and Svelte...',
		timestamp: new Date(Date.now() - 1000 * 60 * 30)
	},
	{
		id: '2',
		title: 'TypeScript generics help',
		preview: 'How do I use generics in TypeScript...',
		timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2)
	},
	{
		id: '3',
		title: 'Tailwind dark mode setup',
		preview: 'What is the best way to implement...',
		timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24)
	},
	{
		id: '4',
		title: 'API authentication patterns',
		preview: 'Can you explain JWT vs sessions...',
		timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2)
	}
];

export const suggestions = [
	'Explain quantum computing in simple terms',
	'Help me write a Python script',
	'What are the best practices for REST APIs?',
	'Create a workout plan for beginners'
];
