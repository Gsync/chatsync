import type { DefaultChatTransport, UIMessage } from 'ai';
import type { Conversation } from '$lib/types/database';
import type { ModelOption } from '$lib/types/models';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SYSTEM_PROMPT } from '$lib/utils/chatSettings';
import type { Scenario } from '$lib/utils/scenario';
import type { FilledTemplate } from '$lib/utils/variables';
import {
	answerQuestion,
	getInputValue,
	getVariableValue,
	getQuestion,
	getSource,
	getSystemPrompt,
	setInputValue,
	setPlainText,
	getTemperature,
	setSystemPrompt,
	setTemperature,
	setVariableValue
} from './chatSetup.svelte';
import { getLatestRun } from './evaluation.svelte';
import {
	canTryOtherValues,
	deleteConversation,
	getChatInstance,
	getConversations,
	getCurrentConversationId,
	getFirstRequest,
	getFirstSavedMessageId,
	getGlobalError,
	getMessages,
	getModelError,
	getNotes,
	getPaneModelId,
	getRecipients,
	getSavedChatTexts,
	getSelectedModel,
	getIsTurnInProgress,
	getTurnMessageIds,
	hasChatStarted,
	isPaneLocked,
	isShowingValues,
	isThirdPaneActive,
	isTurnUnsaved,
	leavePlayground,
	loadConversation,
	openProject,
	sendMessage as sendTurn,
	setAvailableModels,
	setThirdPaneActive,
	requestNewChat,
	requestNewChatWithSameSetup,
	requestOtherValues,
	requestScenario,
	setSelectedModel,
	startNewChat,
	startNewChatWithSameSetup,
	stopAllStreaming,
	toggleValues,
	type PaneId
} from './chatStore.svelte';

type Outgoing = { text: string; metadata?: { filled?: FilledTemplate } };
type FakeChat = {
	messages: UIMessage[];
	transport: DefaultChatTransport<UIMessage>;
	onError: (error: Error) => void;
};

const { send, request } = vi.hoisted(() => ({
	send: vi.fn(),
	request: vi.fn()
}));

vi.mock('@ai-sdk/svelte', () => ({
	Chat: class {
		messages: UIMessage[];
		transport: FakeChat['transport'];
		onError: FakeChat['onError'];
		constructor(init: Partial<FakeChat>) {
			this.messages = init.messages ?? [];
			this.transport = init.transport!;
			this.onError = init.onError!;
		}
		sendMessage = (message: Outgoing) => send(this, message);
		stop = vi.fn();
	}
}));

vi.mock('$lib/utils/apiClient', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/apiClient')>()),
	safeRequestJson: request
}));

function addMessage(
	chat: FakeChat,
	role: 'user' | 'assistant',
	{ text, metadata }: Outgoing
): void {
	const message: UIMessage = {
		id: crypto.randomUUID(),
		role,
		parts: [{ type: 'text', text }],
		metadata
	};
	chat.messages = [...chat.messages, message];
}

function answerWith(reply: string) {
	return async (chat: FakeChat, message: Outgoing) => {
		addMessage(chat, 'user', message);
		addMessage(chat, 'assistant', { text: reply });
	};
}

async function answer(chat: FakeChat, message: Outgoing): Promise<void> {
	await answerWith(`reply to ${message.text}`)(chat, message);
}

async function fail(chat: FakeChat, message: Outgoing): Promise<void> {
	addMessage(chat, 'user', message);
	chat.onError(new Error('model failed'));
}

async function sendText(text: string): Promise<void> {
	setInputValue(text);
	await sendTurn();
}

const TEMPLATE = 'Reply to this {{productName}} ticket: {{ticket}}';
const FINAL_TEXT = 'Reply to this {{ticket}} $&\n ticket: Help';
const VALUES = { productName: '{{ticket}} $&\n', ticket: 'Help' };

async function sendTemplate(): Promise<void> {
	setInputValue(TEMPLATE);
	for (const [name, value] of Object.entries(VALUES)) setVariableValue(name, value);
	await sendTurn();
}

function savedTurns(): { url: string; body: { content: string; responses: unknown[] } }[] {
	return request.mock.calls
		.filter(([url]) => url.endsWith('/messages'))
		.map(([url, init]) => ({ url, body: JSON.parse(init.body) }));
}

function respondToSave(respond: () => unknown): void {
	const respondToOthers = request.getMockImplementation()!;
	request.mockImplementation(async (url: string, init?: RequestInit) =>
		url.endsWith('/messages') ? respond() : respondToOthers(url, init)
	);
}

function lastUserMessageId(paneId: PaneId): string {
	return getChatInstance(paneId)!.messages.findLast((m) => m.role === 'user')!.id;
}

async function sentBody(paneId: PaneId): Promise<{
	modelId: string;
	systemPrompt: string;
	temperature: number | null;
	usesVariables?: boolean;
	messages: UIMessage[];
}> {
	const fetchSpy = vi.fn(async (_url: string, _init: RequestInit) => new Response('data: [DONE]'));
	vi.stubGlobal('fetch', fetchSpy);
	const { messages, transport } = getChatInstance(paneId) as unknown as FakeChat;
	const lastUserIndex = messages.findLastIndex((m) => m.role === 'user');
	await transport.sendMessages({
		trigger: 'submit-message',
		chatId: 'chat',
		messageId: undefined,
		messages: messages.slice(0, lastUserIndex + 1),
		abortSignal: undefined
	});
	vi.unstubAllGlobals();
	return JSON.parse(fetchSpy.mock.calls[0][1].body as string);
}

async function sentTexts(paneId: PaneId): Promise<string[]> {
	const { messages } = await sentBody(paneId);
	return messages.flatMap((m) => m.parts.map((p) => (p.type === 'text' ? p.text : '')));
}

const FIRST: ModelOption = { id: 'ollama:first', name: 'First', provider: 'ollama' };
const SECOND: ModelOption = { id: 'ollama:second', name: 'Second', provider: 'ollama' };
const THIRD: ModelOption = { id: 'ollama:third', name: 'Third', provider: 'ollama' };

function savedTurn(id: string, ...modelIds: string[]) {
	return {
		id,
		template: null as string | null,
		variableValues: null as Record<string, string> | null,
		content: [{ type: 'text', text: id }],
		assistantResponses: modelIds.map((modelId) => ({
			id: `${id}-${modelId}`,
			modelId,
			modelName: modelId,
			content: [{ type: 'text', text: `${id} from ${modelId}` }]
		}))
	};
}

async function loadTurns(...messages: ReturnType<typeof savedTurn>[]): Promise<void> {
	request.mockResolvedValueOnce({ ok: true, data: savedChat({ messages }) });
	await loadConversation('other');
}

function savedChat(chat: {
	systemPrompt?: string;
	temperature?: number;
	messages?: ReturnType<typeof savedTurn>[];
}) {
	return {
		id: 'other',
		systemPrompt: DEFAULT_SYSTEM_PROMPT,
		temperature: null,
		messages: [],
		...chat
	};
}

function shownTexts(paneId: PaneId): string[] {
	const { messages } = getChatInstance(paneId) as unknown as FakeChat;
	return messages.flatMap((m) => m.parts.map((p) => (p.type === 'text' ? p.text : '')));
}

beforeEach(() => {
	vi.resetAllMocks();
	openProject('p1', []);
	setAvailableModels([]);
	setAvailableModels([FIRST, SECOND]);
	send.mockImplementation(answer);
	let saveCount = 0;
	request.mockImplementation(async (url: string, init?: RequestInit) => {
		if (url.endsWith('/messages')) return { ok: true, data: { id: `saved-${++saveCount}` } };
		if (!/^\/api\/conversations(\?projectId=\w+)?$/.test(url))
			return { ok: true, data: savedChat({}) };
		return { ok: true, data: init?.method === 'POST' ? { id: 'c1' } : [{ id: 'c1' }] };
	});
});

it.each(['new chat', 'load conversation', 'stop'])(
	'stops both panes on %s and skips interrupted saves',
	async (action) => {
		const pending = Promise.withResolvers<void>();
		send.mockReturnValue(pending.promise);
		setInputValue('First turn');
		const interrupted = sendTurn();
		const first = getChatInstance(1)!;
		const second = getChatInstance(2)!;
		expect(send).toHaveBeenCalledTimes(2);

		if (action === 'new chat') startNewChat();
		else if (action === 'load conversation') await loadConversation('other');
		else stopAllStreaming();

		expect(first.stop).toHaveBeenCalledOnce();
		expect(second.stop).toHaveBeenCalledOnce();
		if (action === 'load conversation') {
			expect(request).toHaveBeenCalledWith('/api/conversations/other');
			expect(getChatInstance(1)).not.toBe(first);
		}
		request.mockClear();

		const replacement = Promise.withResolvers<void>();
		send.mockReturnValue(replacement.promise);
		setInputValue('Next turn');
		const next = sendTurn();
		expect(send).toHaveBeenCalledTimes(4);
		pending.resolve();
		await interrupted;
		expect(request).not.toHaveBeenCalled();
		stopAllStreaming();
		replacement.resolve();
		await next;
		expect(request).not.toHaveBeenCalled();
	}
);

describe('unsaved turns', () => {
	it('leaves a failed turn out of the next request', async () => {
		await sendText('one');
		send.mockImplementationOnce(answer).mockImplementationOnce(fail);
		await sendText('two');
		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(true);
		expect(isTurnUnsaved(2, lastUserMessageId(2))).toBe(true);
		await sendText('three');

		expect(await sentTexts(1)).toEqual(['one', 'reply to one', 'three']);
		expect(await sentTexts(2)).toEqual(['one', 'reply to one', 'three']);
		expect(savedTurns().map((t) => t.body.content)).toEqual(['one', 'three']);
		expect(getTurnMessageIds()).toEqual(['saved-1', 'saved-2']);
	});

	it('leaves a turn whose save failed out of the next request', async () => {
		respondToSave(() => ({ ok: false, error: new Error('db error') }));
		await sendText('one');

		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(true);
		expect(getGlobalError()).toContain('not saved');
		expect(getIsTurnInProgress()).toBe(false);

		await sendText('two');
		expect(await sentTexts(1)).toEqual(['two']);
	});

	it('leaves a stopped turn out of the next request', async () => {
		const pending = Promise.withResolvers<void>();
		send.mockImplementation(async (chat: FakeChat, { text }: { text: string }) => {
			addMessage(chat, 'user', { text });
			addMessage(chat, 'assistant', { text: 'partial' });
			await pending.promise;
		});
		setInputValue('one');
		const stopped = sendTurn();
		stopAllStreaming();
		pending.resolve();
		await stopped;

		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(true);
		expect(savedTurns()).toEqual([]);

		send.mockImplementation(answer);
		await sendText('two');
		expect(await sentTexts(1)).toEqual(['two']);
	});

	it('does not save a turn when a pane has no reply', async () => {
		send
			.mockImplementationOnce(answer)
			.mockImplementationOnce(async (chat: FakeChat, { text }: { text: string }) =>
				addMessage(chat, 'user', { text })
			);
		await sendText('one');

		expect(request).not.toHaveBeenCalled();
		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(true);
	});

	it('a turn in progress is not marked unsaved', async () => {
		await sendText('one');
		send.mockImplementationOnce(answer).mockImplementationOnce(fail);
		await sendText('two');
		const failedId = lastUserMessageId(1);

		const pendingSave = Promise.withResolvers<unknown>();
		respondToSave(() => pendingSave.promise);
		setInputValue('three');
		const inProgress = sendTurn();
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(2));

		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(false);
		expect(isTurnUnsaved(2, lastUserMessageId(2))).toBe(false);
		expect(isTurnUnsaved(1, failedId)).toBe(true);

		pendingSave.resolve({ ok: true, data: { id: 'saved-3' } });
		await inProgress;
		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(false);
	});

	it('sends the saved turns of a loaded chat', async () => {
		await loadTurns(savedTurn('m1', FIRST.id, SECOND.id));
		expect(isTurnUnsaved(1, 'm1')).toBe(false);
		await sendText('two');

		expect(await sentTexts(2)).toEqual(['m1', 'm1 from ollama:second', 'two']);
	});
});

describe('texts of the saved turns', () => {
	it('lists each request once with three panes', async () => {
		await loadTurns(savedTurn('m1', FIRST.id, SECOND.id, THIRD.id));
		await sendText('two');

		expect(getSavedChatTexts()).toEqual({
			systemPrompt: DEFAULT_SYSTEM_PROMPT,
			requests: ['m1', 'two'],
			replies: [
				'm1 from ollama:first',
				'reply to two',
				'm1 from ollama:second',
				'reply to two',
				'm1 from ollama:third',
				'reply to two'
			]
		});
	});

	it('leaves out unsaved turns', async () => {
		await sendText('one');
		send.mockImplementationOnce(answer).mockImplementationOnce(fail);
		await sendText('two');

		expect(getSavedChatTexts()).toEqual({
			systemPrompt: DEFAULT_SYSTEM_PROMPT,
			requests: ['one'],
			replies: ['reply to one', 'reply to one']
		});
	});
});

describe('saving a turn', () => {
	it('saves the message and all replies in one request, in pane order', async () => {
		send.mockImplementationOnce(answerWith('from 1')).mockImplementationOnce(answerWith('from 2'));
		await sendText('one');

		expect(savedTurns()).toEqual([
			{
				url: '/api/conversations/c1/messages',
				body: {
					content: 'one',
					responses: [
						expect.objectContaining({ modelId: 'ollama:first', content: 'from 1' }),
						expect.objectContaining({ modelId: 'ollama:second', content: 'from 2' })
					]
				}
			}
		]);
		expect(request.mock.calls.filter(([url]) => url.includes('/responses'))).toEqual([]);
	});

	it('waits for the save before sending again', async () => {
		const pendingSave = Promise.withResolvers<unknown>();
		respondToSave(() => pendingSave.promise);
		setInputValue('one');
		const first = sendTurn();
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(1));
		expect(getIsTurnInProgress()).toBe(true);
		send.mockClear();

		await sendText('two');
		expect(send).not.toHaveBeenCalled();
		expect(getInputValue()).toBe('two');

		pendingSave.resolve({ ok: true, data: { id: 'saved-1' } });
		await first;
		expect(getIsTurnInProgress()).toBe(false);
	});

	it('does not touch a new chat when an earlier save finishes', async () => {
		const pendingSave = Promise.withResolvers<unknown>();
		respondToSave(() => pendingSave.promise);
		setInputValue('one');
		const earlier = sendTurn();
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(1));

		startNewChat();
		pendingSave.resolve({ ok: true, data: { id: 'saved-1' } });
		await earlier;

		expect(getCurrentConversationId()).toBeNull();
		expect(getTurnMessageIds()).toEqual([]);
	});

	it('ignores opening the chat that is already open until its turn is saved', async () => {
		await sendText('one');
		const pendingSave = Promise.withResolvers<unknown>();
		respondToSave(() => pendingSave.promise);
		setInputValue('two');
		const second = sendTurn();
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(2));
		request.mockClear();

		await loadConversation('c1');
		expect(request).not.toHaveBeenCalled();
		expect(getIsTurnInProgress()).toBe(true);

		pendingSave.resolve({ ok: true, data: { id: 'saved-2' } });
		await second;
		expect(getTurnMessageIds()).toHaveLength(2);
		expect(getTurnMessageIds().at(-1)).toBe('saved-2');
	});

	it.each(['message', 'chat'])(
		'reports a %s not saved after another chat is opened',
		async (failing) => {
			const pending = Promise.withResolvers<unknown>();
			if (failing === 'chat') request.mockReturnValueOnce(pending.promise);
			else respondToSave(() => pending.promise);
			setInputValue('one');
			const earlier = sendTurn();
			await vi.waitFor(() =>
				expect(failing === 'chat' ? request.mock.calls : savedTurns()).toHaveLength(1)
			);

			await loadTurns(savedTurn('m1', FIRST.id, SECOND.id));
			pending.resolve({ ok: false, error: new Error('db error') });
			await earlier;

			expect(getGlobalError()).toContain('another chat was not saved');
			expect(getCurrentConversationId()).toBe('other');
			expect(getTurnMessageIds()).toEqual(['m1']);
			expect(isTurnUnsaved(1, 'm1')).toBe(false);
		}
	);

	it('saves a turn to its own chat when the user leaves while the chat is created', async () => {
		const pendingCreate = Promise.withResolvers<unknown>();
		request.mockReturnValueOnce(pendingCreate.promise);
		setInputValue('one');
		const earlier = sendTurn();
		await vi.waitFor(() => expect(request).toHaveBeenCalled());

		startNewChat();
		pendingCreate.resolve({ ok: true, data: { id: 'c1' } });
		await earlier;

		expect(savedTurns()).toMatchObject([
			{ url: '/api/conversations/c1/messages', body: { content: 'one' } }
		]);
		expect(savedTurns()[0].body.responses).toHaveLength(2);
		expect(getConversations().map((c) => c.id)).toContain('c1');
		expect(getCurrentConversationId()).toBeNull();
		expect(getTurnMessageIds()).toEqual([]);
	});
});

describe('evaluation of a loaded chat', () => {
	it('sets the latest run, and clears it for a chat without one', async () => {
		const messages = [savedTurn('m1', FIRST.id, SECOND.id)];
		const latestEvaluation = { id: 'e1', messageId: 'm1', scores: [] };
		request.mockResolvedValueOnce({
			ok: true,
			data: { ...savedChat({ messages }), latestEvaluation }
		});
		await loadConversation('other');
		expect(getLatestRun()).toEqual(latestEvaluation);

		request.mockResolvedValueOnce({
			ok: true,
			data: { ...savedChat({ messages }), latestEvaluation: null }
		});
		await loadConversation('other');
		expect(getLatestRun()).toBeNull();
	});

	it('gives the model of each pane, even when it is no longer listed', async () => {
		await loadTurns(savedTurn('m1', SECOND.id, 'ollama:gone'));

		expect(getPaneModelId(1)).toBe(SECOND.id);
		expect(getPaneModelId(2)).toBe('ollama:gone');
		expect(getPaneModelId(3)).toBeNull();
	});
});

describe('replies stay under the right model', () => {
	it('a locked pane keeps its model when it disappears from the list', async () => {
		await sendText('one');
		setAvailableModels([FIRST]);
		expect(getModelError(2)).toBeNull();
		await sendText('two');

		expect((await sentBody(2)).modelId).toBe(SECOND.id);
	});

	it('an unlocked pane still picks another model', () => {
		setAvailableModels([FIRST, THIRD]);

		expect(getSelectedModel(2)?.id).toBe(THIRD.id);
	});

	it('a new chat replaces a model that disappeared while its pane was locked', async () => {
		await sendText('one');
		setAvailableModels([FIRST, THIRD]);
		startNewChat();
		await sendText('two');

		expect((await sentBody(2)).modelId).toBe(THIRD.id);
	});

	it('matches replies to panes by model only', async () => {
		await loadTurns(savedTurn('one', FIRST.id, SECOND.id), savedTurn('two', FIRST.id, THIRD.id));

		expect(shownTexts(2)).toEqual(['one', 'one from ollama:second', 'two']);
	});

	it('loads both panes when the first turn was half-saved', async () => {
		await loadTurns(savedTurn('one', FIRST.id), savedTurn('two', FIRST.id, THIRD.id));

		expect(shownTexts(2)).toEqual(['one', 'two', 'two from ollama:third']);
		expect(isPaneLocked(2)).toBe(true);
		expect((await sentBody(2)).modelId).toBe(THIRD.id);
	});

	it('an unlocked pane of a loaded chat drops an unlisted model', async () => {
		await loadTurns(savedTurn('one', FIRST.id, THIRD.id));
		await loadTurns(savedTurn('two', FIRST.id));
		await sendText('three');

		expect((await sentBody(2)).modelId).toBe(SECOND.id);
		expect(getSelectedModel(2)?.id).toBe(SECOND.id);
	});

	it('a pane without a model does not keep the previous chat', async () => {
		await loadTurns(savedTurn('one', FIRST.id, SECOND.id));
		setAvailableModels([]);
		await loadTurns(savedTurn('two', FIRST.id));

		expect(shownTexts(2)).toEqual(['two']);
	});

	it('a third pane added later drops an unlisted model', async () => {
		await loadTurns(savedTurn('one', FIRST.id, SECOND.id, 'ollama:gone'));
		await loadTurns(savedTurn('two', FIRST.id, SECOND.id));
		setAvailableModels([FIRST, SECOND, THIRD]);
		startNewChat();
		setThirdPaneActive(true);
		await sendText('three');

		expect((await sentBody(3)).modelId).toBe(THIRD.id);
	});
});

describe('system prompt', () => {
	const createdWith = (): unknown =>
		JSON.parse(request.mock.calls.find(([url]) => url === '/api/conversations')![1].body);

	it('is the same for every pane and turn, and is saved with the chat', async () => {
		setAvailableModels([FIRST, SECOND, THIRD]);
		setThirdPaneActive(true);
		setSystemPrompt('Reply only in French');
		await sendText('one');
		await sendText('two');

		for (const paneId of [1, 2, 3] as PaneId[]) {
			expect((await sentBody(paneId)).systemPrompt).toBe('Reply only in French');
		}
		expect(createdWith()).toMatchObject({ projectId: 'p1', systemPrompt: 'Reply only in French' });
	});

	it('is sent as none when it only has blank lines', async () => {
		setSystemPrompt(' \n ');
		await sendText('one');
		expect((await sentBody(1)).systemPrompt).toBe('');
	});

	it('is saved as it was sent when the user leaves during the reply', async () => {
		const pending = Promise.withResolvers<void>();
		setSystemPrompt('Be brief.');
		request.mockReturnValueOnce(
			pending.promise.then(() => ({ ok: true, data: { id: 'c1' } })) as never
		);
		const earlier = sendText('one');
		await vi.waitFor(() => expect(request).toHaveBeenCalled());
		openProject('p2', []);
		pending.resolve();
		await earlier;
		expect(createdWith()).toMatchObject({ projectId: 'p1', systemPrompt: 'Be brief.' });
		expect(getSystemPrompt()).toBe(DEFAULT_SYSTEM_PROMPT);

		// The late save marked p1 as out of date, so let its list reload before the next test.
		openProject('p1', []);
		await vi.waitFor(() => expect(getConversations()).toHaveLength(1));
	});

	it('locks on the first send, even when it fails, and the panel starts a new chat with the same text', async () => {
		setSystemPrompt('Be brief.');
		expect(hasChatStarted()).toBe(false);
		send.mockImplementation(fail);
		await sendText('one');
		expect(hasChatStarted()).toBe(true);

		startNewChatWithSameSetup();
		expect(hasChatStarted()).toBe(false);
		expect(getSystemPrompt()).toBe('Be brief.');
	});

	it('is joined by the temperature, which follows the same rules', async () => {
		setTemperature(0.3);
		await sendText('one');
		await sendText('two');
		expect((await sentBody(2)).temperature).toBe(0.3);
		expect(createdWith()).toMatchObject({ temperature: 0.3 });

		startNewChatWithSameSetup();
		expect(getTemperature()).toBe(0.3);
		startNewChat();
		expect(getTemperature()).toBeNull();
		request.mockResolvedValue({ ok: true, data: savedChat({ temperature: 1.5 }) });
		await loadConversation('other');
		expect(getTemperature()).toBe(1.5);
		openProject('p2', []);
		expect(getTemperature()).toBeNull();
	});

	it('goes back to the default in a new chat, without asking when it was saved', async () => {
		setSystemPrompt('Be brief.');
		await sendText('one');
		requestNewChat();
		expect(getQuestion()).toBeNull();
		expect(hasChatStarted()).toBe(false);
		expect(getSystemPrompt()).toBe(DEFAULT_SYSTEM_PROMPT);
	});

	it('asks before a new chat would lose text, and Cancel keeps everything', () => {
		setSystemPrompt('My draft');
		setInputValue('my message');
		requestNewChat();
		answerQuestion(false);
		expect(getSystemPrompt()).toBe('My draft');

		requestNewChat();
		answerQuestion(true);
		expect(getSystemPrompt()).toBe(DEFAULT_SYSTEM_PROMPT);
		expect(getInputValue()).toBe('my message');
	});

	it('locks a saved chat that has no saved turns', async () => {
		await loadConversation('other');
		expect(hasChatStarted()).toBe(true);
	});

	it('asks before opening a chat would lose text, and Cancel keeps everything', async () => {
		setSystemPrompt('My draft');
		setInputValue('my message');
		request.mockResolvedValue({ ok: true, data: savedChat({ systemPrompt: 'Saved' }) });

		await loadConversation('other');
		expect(getQuestion()?.title).toBe('Replace your current text?');
		answerQuestion(false);
		expect(getCurrentConversationId()).toBeNull();
		expect(getSystemPrompt()).toBe('My draft');

		await loadConversation('other');
		answerQuestion(true);
		expect(getCurrentConversationId()).toBe('other');
		expect(getSystemPrompt()).toBe('Saved');
		expect(getInputValue()).toBe('my message');
	});

	it('never asks when moving between saved chats', async () => {
		setSystemPrompt('Be brief.');
		await sendText('one');
		request.mockResolvedValue({ ok: true, data: savedChat({ systemPrompt: 'Saved' }) });
		await loadConversation('other');
		expect(getQuestion()).toBeNull();
		expect(getSystemPrompt()).toBe('Saved');
		await loadConversation('other');
		expect(getQuestion()).toBeNull();
	});

	it('drops the question when another project opens', async () => {
		setSystemPrompt('My draft');
		await loadConversation('other');
		expect(getQuestion()).not.toBeNull();
		openProject('p2', []);
		expect(getQuestion()).toBeNull();
		expect(getSystemPrompt()).toBe(DEFAULT_SYSTEM_PROMPT);
	});
});

describe('opening the Prompts page', () => {
	it('lets a finished turn save, and does not mark it unsaved', async () => {
		const save = Promise.withResolvers<unknown>();
		respondToSave(() => save.promise);
		const turn = sendText('one');
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(1));
		leavePlayground();
		save.resolve({ ok: true, data: { id: 'saved-1' } });
		await turn;
		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(false);
	});

	it('stops replies, and leaves the turn unsaved', async () => {
		const reply = Promise.withResolvers<void>();
		send.mockImplementation(async (chat, message) => {
			chat.status = 'streaming';
			await answer(chat, message);
			await reply.promise;
			chat.status = 'ready';
		});
		const turn = sendText('one');
		await vi.waitFor(() => expect(shownTexts(2)).toHaveLength(2));
		const chat = getChatInstance(1)!;
		leavePlayground();
		expect(chat.stop).toHaveBeenCalledOnce();
		reply.resolve();
		await turn;
		expect(savedTurns()).toEqual([]);
		expect(isTurnUnsaved(1, lastUserMessageId(1))).toBe(true);
	});
});

describe('leaving before a request finishes', () => {
	const inOtherProject = { id: 'b1' } as Conversation;

	it('keeps a late save in its own project', async () => {
		const pendingCreate = Promise.withResolvers<unknown>();
		request.mockReturnValueOnce(pendingCreate.promise);
		setInputValue('one');
		const earlier = sendTurn();
		await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
		expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
			projectId: 'p1',
			systemPrompt: DEFAULT_SYSTEM_PROMPT,
			temperature: null
		});

		openProject('p2', [inOtherProject]);
		pendingCreate.resolve({ ok: true, data: { id: 'c1' } });
		await earlier;

		expect(savedTurns()).toMatchObject([{ url: '/api/conversations/c1/messages' }]);
		expect(getConversations()).toEqual([inOtherProject]);
		expect(getCurrentConversationId()).toBeNull();

		openProject('p1', []);
		await vi.waitFor(() => expect(getConversations().map((c) => c.id)).toEqual(['c1']));
	});

	it.each(['switching project', 'switching and returning', 'starting a chat', 'sending a message'])(
		'does not open a chat that loads after %s',
		async (move) => {
			const pendingLoad = Promise.withResolvers<unknown>();
			request.mockReturnValueOnce(pendingLoad.promise);
			const late = loadConversation('other');

			if (move === 'starting a chat') startNewChat();
			else if (move === 'sending a message') await sendText('one');
			else openProject('p2', []);
			if (move === 'switching and returning') openProject('p1', []);
			const openId = getCurrentConversationId();

			pendingLoad.resolve({
				ok: true,
				data: savedChat({ messages: [savedTurn('m1', FIRST.id, SECOND.id)] })
			});
			await late;

			expect(getCurrentConversationId()).toBe(openId);
			expect(shownTexts(1)).not.toContain('m1');
		}
	);

	it.each(['before', 'after'])(
		'a late delete does not clear a chat opened %s it finishes',
		async (opened) => {
			await sendText('one');
			const pendingDelete = Promise.withResolvers<unknown>();
			const pendingLoad = Promise.withResolvers<unknown>();
			request.mockReturnValueOnce(pendingDelete.promise).mockReturnValueOnce(pendingLoad.promise);
			const deletion = deleteConversation('c1');
			const load = loadConversation('other');
			const finishDelete = async () => {
				pendingDelete.resolve({ ok: true, data: undefined });
				await deletion;
			};

			if (opened === 'after') await finishDelete();
			pendingLoad.resolve({ ok: true, data: savedChat({}) });
			await load;
			if (opened === 'before') await finishDelete();

			expect(getCurrentConversationId()).toBe('other');
		}
	);
});

describe('variables', () => {
	it('sends the models only the final text, and saves the template with its values', async () => {
		await sendTemplate();

		const body = await sentBody(1);
		expect(body.usesVariables).toBe(true);
		expect(await sentTexts(1)).toEqual([FINAL_TEXT]);
		expect(JSON.stringify(body)).not.toContain('productName');
		expect(savedTurns()[0].body).toEqual({
			template: TEMPLATE,
			values: VALUES,
			responses: expect.any(Array)
		});
		expect(getSavedChatTexts().requests).toEqual([FINAL_TEXT]);
	});

	it('counts a saved earlier turn, but not an unsaved one', async () => {
		send.mockImplementation(fail);
		await sendTemplate();
		send.mockImplementation(answer);
		await sendText('two');
		expect(await sentBody(1)).not.toHaveProperty('usesVariables');

		await sendTemplate();
		await sendText('four');
		expect((await sentBody(1)).usesVariables).toBe(true);
	});

	it('are read back when a chat is opened', async () => {
		const turn = savedTurn('m1', FIRST.id, SECOND.id);
		await loadTurns({ ...turn, template: TEMPLATE, variableValues: VALUES });

		expect(getMessages(1)[0].metadata).toEqual({
			filled: { template: TEMPLATE, values: VALUES }
		});
		await sendText('two');
		expect((await sentBody(1)).usesVariables).toBe(true);
	});
});

describe('trying other values', () => {
	const onStart = vi.fn();

	it('starts a chat with the same setup and three panes, and sends nothing', async () => {
		setAvailableModels([FIRST, SECOND, THIRD]);
		setThirdPaneActive(true);
		setSystemPrompt('Be brief.');
		setTemperature(0.3);
		await sendTemplate();
		toggleValues(0);
		send.mockClear();

		requestOtherValues(onStart);

		expect(onStart).toHaveBeenCalledOnce();
		expect(send).not.toHaveBeenCalled();
		expect(getCurrentConversationId()).toBeNull();
		expect(hasChatStarted()).toBe(false);
		expect(isShowingValues(0)).toBe(false);
		expect(getInputValue()).toBe(TEMPLATE);
		expect(getVariableValue('productName')).toBe(VALUES.productName);
		expect(getSystemPrompt()).toBe('Be brief.');
		expect(getTemperature()).toBe(0.3);
		expect(isThirdPaneActive()).toBe(true);
		expect(([1, 2, 3] as PaneId[]).map((id) => getSelectedModel(id)?.id)).toEqual([
			FIRST.id,
			SECOND.id,
			THIRD.id
		]);
		expect(shownTexts(3)).toEqual([]);
	});

	it('asks before replacing unsent text, and Cancel keeps everything', async () => {
		await sendTemplate();
		setInputValue('Unsent');

		requestOtherValues(onStart);
		expect(getQuestion()?.title).toBe('Replace your current text?');
		answerQuestion(false);
		expect(onStart).not.toHaveBeenCalled();
		expect(getInputValue()).toBe('Unsent');
		expect(getCurrentConversationId()).toBe('c1');

		requestOtherValues(onStart);
		answerQuestion(true);
		expect(getInputValue()).toBe(TEMPLATE);
	});

	it('keeps its own setup when another chat finishes loading behind the question', async () => {
		await sendTemplate();
		setInputValue('Unsent');
		const load = Promise.withResolvers<unknown>();
		request.mockImplementation(() => load.promise);
		const loading = loadConversation('other');

		requestOtherValues(onStart);
		load.resolve({ ok: true, data: savedChat({ temperature: 1.5 }) });
		await loading;
		expect(getCurrentConversationId()).toBe('c1');

		answerQuestion(true);
		expect(getTemperature()).toBeNull();
		expect(getInputValue()).toBe(TEMPLATE);
	});

	it('asks before replacing a hidden value, but only with a different one', async () => {
		await sendTemplate();
		setVariableValue('ticket', 'Pasted');
		requestOtherValues(onStart);
		expect(getQuestion()).not.toBeNull();
		answerQuestion(false);
		expect(getVariableValue('ticket')).toBe('Pasted');

		setVariableValue('ticket', VALUES.ticket);
		requestOtherValues(onStart);
		expect(getQuestion()).toBeNull();
		expect(onStart).toHaveBeenCalledOnce();
	});

	it('works after a failed first turn', async () => {
		send.mockImplementation(fail);
		await sendTemplate();
		requestOtherValues(onStart);
		expect(getVariableValue('ticket')).toBe('Help');
	});

	it('works in a reopened chat', async () => {
		const turn = savedTurn('m1', FIRST.id, SECOND.id);
		await loadTurns({ ...turn, template: TEMPLATE, variableValues: VALUES });
		requestOtherValues(onStart);
		expect(getInputValue()).toBe(TEMPLATE);
	});

	it('does nothing when the first message had no variables', async () => {
		await sendText('one');
		await sendTemplate();
		requestOtherValues(onStart);
		expect(onStart).not.toHaveBeenCalled();
	});

	it('waits until a follow-up is saved', async () => {
		await sendTemplate();
		const save = Promise.withResolvers<unknown>();
		respondToSave(() => save.promise);
		const followUp = sendText('two');
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(2));

		requestOtherValues(onStart);
		expect(canTryOtherValues()).toBe(false);
		expect(onStart).not.toHaveBeenCalled();

		save.resolve({ ok: true, data: { id: 'saved-2' } });
		await followUp;
		expect(canTryOtherValues()).toBe(true);
	});
});

describe('the text a prompt is saved from', () => {
	it('is the template of the first message, without its values', async () => {
		await sendTemplate();
		await sendText('two');
		expect(getFirstRequest()).toEqual({ text: TEMPLATE, isTemplate: true });
	});

	it('is the text itself when it was sent as plain text', async () => {
		setInputValue(TEMPLATE);
		setPlainText(true);
		await sendTurn();
		expect(getFirstRequest()).toEqual({ text: TEMPLATE, isTemplate: false });
	});
});

describe('saving a test case', () => {
	it("gives the first message's ID only once its turn is saved", async () => {
		const pendingSave = Promise.withResolvers<unknown>();
		respondToSave(() => pendingSave.promise);
		setInputValue('one');
		const turn = sendTurn();
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(1));
		expect(getFirstSavedMessageId()).toBeNull();

		pendingSave.resolve({ ok: true, data: { id: 'saved-1' } });
		await turn;
		expect(getFirstSavedMessageId()).toBe('saved-1');
	});

	it('gives none when the first turn failed, until the chat is opened again', async () => {
		send.mockImplementationOnce(answer).mockImplementationOnce(fail);
		await sendText('one');
		await sendText('two');
		expect(getTurnMessageIds()).toEqual(['saved-1']);
		expect(getFirstSavedMessageId()).toBeNull();

		await loadTurns(savedTurn('saved-1', FIRST.id, SECOND.id));
		expect(getFirstSavedMessageId()).toBe('saved-1');
	});

	it("keeps the first message's ID while a follow-up runs", async () => {
		await sendText('one');
		const reply = Promise.withResolvers<void>();
		send.mockReturnValue(reply.promise);
		setInputValue('two');
		const followUp = sendTurn();

		expect(getIsTurnInProgress()).toBe(true);
		expect(getFirstSavedMessageId()).toBe('saved-1');

		stopAllStreaming();
		reply.resolve();
		await followUp;
	});
});

describe('opening a test case', () => {
	const onStart = vi.fn();
	const FOURTH: ModelOption = { id: 'ollama:fourth', name: 'Fourth', provider: 'ollama' };
	const scenario: Scenario = {
		systemPrompt: 'Old text',
		template: TEMPLATE,
		isPlainText: false,
		values: VALUES,
		temperature: 0.2,
		modelId: THIRD.id,
		modelName: 'Third'
	};

	function open(changes: Partial<Scenario> = {}): void {
		const label = { name: 'Career gap', datasetName: 'Resumes' };
		requestScenario({ scenario: { ...scenario, ...changes }, label, prompts: [] }, { onStart });
	}

	function paneModels(): (string | undefined)[] {
		const panes: PaneId[] = isThirdPaneActive() ? [1, 2, 3] : [1, 2];
		return panes.map((id) => getSelectedModel(id)?.id);
	}

	it('starts a chat with its setup and model, and sends nothing', async () => {
		setAvailableModels([FIRST, SECOND, THIRD]);
		await sendText('one');
		send.mockClear();
		open();

		expect(onStart).toHaveBeenCalledOnce();
		expect(send).not.toHaveBeenCalled();
		expect(getCurrentConversationId()).toBeNull();
		expect(hasChatStarted()).toBe(false);
		expect(getSystemPrompt()).toBe('Old text');
		expect(getTemperature()).toBe(0.2);
		expect(getInputValue()).toBe(TEMPLATE);
		expect(getVariableValue('ticket')).toBe('Help');
		expect(paneModels()).toEqual([THIRD.id, SECOND.id]);
		expect(getRecipients().map(({ name }) => name)).toEqual(['Third', 'Second']);
	});

	it('keeps three panes, and a third pane added later gets its own model', () => {
		setAvailableModels([FIRST, SECOND, THIRD, FOURTH]);
		setThirdPaneActive(true);
		open({ modelId: FOURTH.id });
		expect(paneModels()).toEqual([FOURTH.id, SECOND.id, THIRD.id]);

		// A new chat closes pane 3 but leaves it its model.
		startNewChat();
		open({ modelId: THIRD.id });
		expect(paneModels()).toEqual([THIRD.id, SECOND.id]);
		setThirdPaneActive(true);
		expect(new Set(paneModels()).size).toBe(3);
	});

	it('places the original model once it becomes available', () => {
		open();
		expect(paneModels()).toEqual([FIRST.id, SECOND.id]);
		expect(getNotes()[0].text).toContain('Third');
		setAvailableModels([FIRST, SECOND, THIRD]);
		expect(paneModels()).toEqual([THIRD.id, SECOND.id]);
		expect(getNotes().some(({ text }) => text.includes('Third'))).toBe(false);
	});

	it.each([
		['the user chose a model', async () => setSelectedModel(1, SECOND.id), SECOND.id],
		['a message was sent', async () => sendTurn(), FIRST.id],
		['the line is gone', async () => startNewChat(), FIRST.id]
	])('leaves the panes alone after %s', async (_, act, expected) => {
		open();
		await act();
		setAvailableModels([FIRST, SECOND, THIRD]);
		expect(getPaneModelId(1)).toBe(expected);
	});

	it('asks before replacing typed text, and Cancel keeps everything', () => {
		setInputValue('Unsent');
		open();
		expect(getQuestion()?.title).toBe('Replace your current text?');
		answerQuestion(false);
		expect(onStart).not.toHaveBeenCalled();
		expect(getInputValue()).toBe('Unsent');
		expect(getSource()).toBeNull();

		open();
		answerQuestion(true);
		expect(getInputValue()).toBe(TEMPLATE);
	});

	it.each(['Unsent', ''])(
		'is never replaced by a chat that loads late (message: "%s")',
		async (text) => {
			setInputValue(text);
			const load = Promise.withResolvers<unknown>();
			request.mockImplementation(() => load.promise);
			const loading = loadConversation('other');
			open();
			load.resolve({ ok: true, data: savedChat({ systemPrompt: 'Other' }) });
			await loading;
			if (text) answerQuestion(true);
			expect(getSystemPrompt()).toBe('Old text');
			expect(getSource()).not.toBeNull();
		}
	);

	it('lets a turn that is being saved finish in its own chat', async () => {
		const save = Promise.withResolvers<unknown>();
		respondToSave(() => save.promise);
		const sending = sendText('one');
		await vi.waitFor(() => expect(savedTurns()).toHaveLength(1));
		open();
		save.resolve({ ok: true, data: { id: 'saved-1' } });
		await sending;
		expect(savedTurns()[0].url).toContain('/c1/');
		expect(getCurrentConversationId()).toBeNull();
		expect(getTurnMessageIds()).toEqual([]);
	});

	it('New chat in the panel brings back the first message and keeps the rest', async () => {
		setAvailableModels([FIRST, SECOND, THIRD]);
		setThirdPaneActive(true);
		open();
		setSystemPrompt('Fixed');
		const panes = paneModels();
		await sendTurn();
		expect(getRecipients()).toEqual([]);

		requestNewChatWithSameSetup();
		expect(getQuestion()).toBeNull();
		expect(hasChatStarted()).toBe(false);
		expect(getInputValue()).toBe(TEMPLATE);
		expect(getVariableValue('ticket')).toBe('Help');
		expect(getSystemPrompt()).toBe('Fixed');
		expect(getSource()?.label.name).toBe('Career gap');
		expect(paneModels()).toEqual(panes);
		expect(getRecipients()).toHaveLength(3);
	});

	it('New chat in the panel asks before replacing a follow-up', async () => {
		open();
		await sendTurn();
		setInputValue('Follow-up');
		requestNewChatWithSameSetup();
		expect(getQuestion()).not.toBeNull();
		answerQuestion(false);
		expect(getInputValue()).toBe('Follow-up');
		expect(hasChatStarted()).toBe(true);
	});

	it('does not ask again after a saved message was filled in and left alone', async () => {
		open();
		setVariableValue('ticket', 'Changed');
		await sendTurn();
		requestNewChatWithSameSetup();
		open({ template: 'Next {{x}}', values: { x: '1' } });
		expect(getQuestion()).toBeNull();
		expect(getInputValue()).toBe('Next {{x}}');
	});
});
