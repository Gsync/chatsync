import { Chat } from '@ai-sdk/svelte';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type {
	AssistantResponse,
	Conversation,
	ConversationSummary,
	ConversationWithMessages,
	ReplyPayload,
	SavedTurn
} from '$lib/types/database';
import type { ModelOption } from '$lib/types/models';
import {
	ask,
	clearSentMessage,
	closePanel,
	continueInNewChat,
	fillScenario,
	getChatSettings,
	getOutgoingMessage,
	getSource,
	getSystemPrompt,
	markModelChosen,
	markSystemPromptSaved,
	repeatMessage,
	resetSetup,
	showChatSetup,
	startNewSetup,
	wouldLoseSystemPrompt,
	wouldOpeningLoseText,
	wouldRepeatingLoseText
} from '$lib/state/chatSetup.svelte';
import {
	clearEvaluations,
	setConversationJudgeModelId,
	setLatestRun
} from '$lib/state/evaluation.svelte';
import { safeRequestJson, formatErrorForUi } from '$lib/utils/apiClient';
import { DEFAULT_SYSTEM_PROMPT, type ChatSettings } from '$lib/utils/chatSettings';
import type { OutgoingMessage, RepeatedMessage } from '$lib/utils/chatSetup';
import type { ChatTexts } from '$lib/utils/evaluationLimit';
import {
	getSourceNotes,
	placeOriginalModel,
	type OpenedScenario,
	type SourceNote
} from '$lib/utils/scenario';
import type { FilledTemplate } from '$lib/utils/variables';
import {
	generateLocalId,
	extractTextFromMessage,
	formatModelErrorForUi,
	selectMessagesToSend,
	toChatRequest
} from '$lib/utils/chatUtils';

export type PaneId = 1 | 2 | 3;

export interface MessageMetadata {
	inputTokens?: number;
	outputTokens?: number;
	ttftMs?: number;
	totalLatencyMs?: number;
	finishReason?: string;
	startTime?: number;
	isError?: boolean;
	isTemperatureDropped?: boolean;
	// Only on a user message that used variables.
	filled?: FilledTemplate;
}

type ChatMessage = UIMessage<MessageMetadata>;

let availableModels = $state<ModelOption[]>([]);
let modelsLoaded = $state(false);
let modelsFailed = $state(false);
const selectedModels = $state<Record<PaneId, string>>({ 1: '', 2: '', 3: '' });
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
// Set from send until the save succeeds or fails, or the user stops or leaves the turn.
let activeTurn = $state<symbol | null>(null);
// Only these are sent back to the models, so a turn the judge can't see never reaches them.
const savedMessageIds = new SvelteSet<string>();

let thirdPaneActive = $state(false);
// By turn, not message ID, because each pane has its own IDs and they open together.
const turnsShowingValues = new SvelteSet<number>();

// Async work outlives a project switch, so it compares against this instead of the address.
let openProjectId = $state<string | null>(null);
// Replaced whenever the user starts, opens or switches to something else, so a late chat load can tell.
let currentView = Symbol();
// Projects whose chats changed while another project was open. Data loaded on hover can miss that.
const staleProjectIds = new SvelteSet<string>();
// Turns being saved, with their project. activeTurn is no use here: leaving the turn clears it.
const savingTurns = new SvelteMap<symbol, string>();

export function getActivePaneIds(): PaneId[] {
	return thirdPaneActive ? [1, 2, 3] : [1, 2];
}

export function isThirdPaneActive(): boolean {
	return thirdPaneActive;
}

export function setThirdPaneActive(active: boolean): void {
	thirdPaneActive = active;
	if (active) {
		// clearChat() leaves pane 3 its model, which another pane can have taken since.
		if ([selectedModels[1], selectedModels[2]].includes(selectedModels[3])) selectedModels[3] = '';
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

// A chat opened without saved turns has no locked panes, but its system prompt is already saved.
export function hasChatStarted(): boolean {
	return currentConversationId !== null || Object.values(lockedPanes).some(Boolean);
}

export function canToggleThirdPane(): boolean {
	for (const paneId of getActivePaneIds()) {
		if (lockedPanes[paneId]) return false;
	}
	return true;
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

export function getModelsLoaded(): boolean {
	return modelsLoaded;
}

export function getModelsFailed(): boolean {
	return modelsFailed;
}

export function setModelsFailed(): void {
	modelsFailed = true;
}

export function setAvailableModels(models: ModelOption[]): void {
	availableModels = models;
	modelsLoaded = true;
	modelsFailed = false;
	replaceUnlistedModels();
	placeScenarioModels();
}

function replaceUnlistedModels(): void {
	for (const paneId of [1, 2, 3] as PaneId[]) {
		if (lockedPanes[paneId]) continue;
		const current = selectedModels[paneId];
		if (current && !availableModels.some((m) => m.id === current)) {
			selectedModels[paneId] = '';
		}
	}

	initializePane(1);
	initializePane(2);
	if (thirdPaneActive) {
		initializePane(3);
	}
}

export function getSelectedModel(paneId: PaneId): ModelOption | null {
	if (availableModels.length === 0) return null;
	const modelId = selectedModels[paneId] ?? availableModels[0]?.id;
	const model = availableModels.find((m) => m.id === modelId);
	return model ?? (lockedPanes[paneId] ? null : availableModels[0]);
}

export function setSelectedModel(paneId: PaneId, modelId: string): void {
	markModelChosen();
	assignModel(paneId, modelId);
}

function assignModel(paneId: PaneId, modelId: string): void {
	selectedModels[paneId] = modelId;

	// Recreate chat instance with new model
	createChatInstance(paneId);
}

// Runs again whenever the list changes, until the user chooses a model or sends.
function placeScenarioModels(): void {
	const source = getSource();
	if (!modelsLoaded || !source || source.hasChosenModel || source.hasSent) return;
	const { modelId } = source.scenario;
	// A test case made by hand has no model, so the panes keep theirs.
	if (modelId === null) return;
	const paneIds = getActivePaneIds();
	const placed = placeOriginalModel({
		panes: paneIds.map((paneId) => selectedModels[paneId]),
		originalId: modelId,
		availableIds: availableModels.map(({ id }) => id)
	});
	paneIds.forEach((paneId, index) => {
		if (selectedModels[paneId] !== placed[index]) assignModel(paneId, placed[index]);
	});
}

// Empty once the chat has started, and until a model is available.
export function getRecipients(): ModelOption[] {
	if (hasChatStarted()) return [];
	const models = getActivePaneIds()
		.map(getSelectedModel)
		.filter((model) => model !== null);
	return models.filter((model, index) => models.indexOf(model) === index);
}

// For the line above the message box.
export function getNotes(): SourceNote[] {
	const source = getSource();
	if (!source) return [];
	return getSourceNotes(source, modelsLoaded ? availableModels.map(({ id }) => id) : null);
}

export function isPaneLocked(paneId: PaneId): boolean {
	return lockedPanes[paneId] ?? false;
}

export function getLockedModelName(paneId: PaneId): string | null {
	return lockedModelNames[paneId] || null;
}

export function getPaneModelId(paneId: PaneId): string | null {
	return selectedModels[paneId] || null;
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

	chatInstances[paneId] = createChat({ paneId, modelId, messages: [] });
}

function createChat(options: {
	paneId: PaneId;
	modelId: string;
	messages: ChatMessage[];
	onFailure?: () => void;
}): Chat<ChatMessage> {
	const { paneId, modelId, messages, onFailure } = options;

	return new Chat<ChatMessage>({
		transport: new DefaultChatTransport({
			api: '/api/chat',
			body: { modelId, ...getChatSettings() },
			prepareSendMessagesRequest: ({ body, messages }) => ({
				body: { ...body, ...toChatRequest(selectMessagesToSend(messages, savedMessageIds)) }
			})
		}),
		messages,
		onError: (e) => {
			onFailure?.();
			paneErrors[paneId] = null;
			showPaneErrorAsMessage(paneId, formatModelErrorForUi(modelId, e));
		}
	});
}

export function getChatInstance(paneId: PaneId): Chat<ChatMessage> | null {
	return chatInstances[paneId];
}

export function getMessages(paneId: PaneId): ChatMessage[] {
	return chatInstances[paneId]?.messages ?? [];
}

function getFirstMessage(): ChatMessage | undefined {
	return getActivePaneIds().flatMap(getMessages)[0];
}

function getFirstFilled(): FilledTemplate | null {
	return getFirstMessage()?.metadata?.filled ?? null;
}

// The template rather than the final text, so a saved prompt never contains the values.
export function getFirstRequest(): { text: string; isTemplate: boolean } | null {
	const first = getFirstMessage();
	if (!first) return null;
	const template = getFirstFilled()?.template;
	return { text: template ?? extractTextFromMessage(first), isTemplate: template !== undefined };
}

// Null until the first message on screen is saved. If the first turn failed, turnMessageIds starts
// with a later message.
export function getFirstSavedMessageId(): string | null {
	const first = getFirstMessage();
	if (!first || !savedMessageIds.has(first.id)) return null;
	return turnMessageIds[0] ?? null;
}

export function getIsLoading(paneId: PaneId): boolean {
	return (
		chatInstances[paneId]?.status === 'streaming' || chatInstances[paneId]?.status === 'submitted'
	);
}

export function getIsAnyLoading(): boolean {
	return getActivePaneIds().some((id) => getIsLoading(id));
}

export function getIsTurnInProgress(): boolean {
	return activeTurn !== null;
}

export function isShowingValues(turnIndex: number): boolean {
	return turnsShowingValues.has(turnIndex);
}

export function toggleValues(turnIndex: number): void {
	if (!turnsShowingValues.delete(turnIndex)) turnsShowingValues.add(turnIndex);
}

// Starting a new chat would stop the replies, or leave the user before their turn is saved.
export function canTryOtherValues(): boolean {
	return !getIsTurnInProgress() && !getIsAnyLoading();
}

export function isTurnUnsaved(paneId: PaneId, messageId: string): boolean {
	if (savedMessageIds.has(messageId)) return false;
	if (activeTurn === null) return true;
	return messageId !== getMessages(paneId).findLast((m) => m.role === 'user')?.id;
}

type PaneTurn = { modelId: string; chat: Chat<ChatMessage>; startIndex: number };
type TurnToSave = {
	turn: symbol;
	message: OutgoingMessage;
	settings: ChatSettings;
	replies: ReplyPayload[];
	messageIds: string[];
};

export async function sendMessage(): Promise<void> {
	const message = getOutgoingMessage();
	if (!message.text || getIsTurnInProgress() || getIsAnyLoading()) return;
	if (!getActivePaneIds().some((paneId) => selectedModels[paneId])) return;
	clearErrors();

	clearSentMessage();
	lockActivePanes();
	// Kept for the save, which can finish after the user has moved to another chat.
	const settings = getChatSettings();

	const turn = Symbol();
	activeTurn = turn;
	currentView = Symbol();
	try {
		const panes = await streamTurn(message);
		if (!panes || activeTurn !== turn) return;

		const replies = collectReplies(panes);
		if (!replies) return;

		const messageIds = panes.flatMap((pane) => getTurnMessages(pane).map((m) => m.id));
		await saveTurn({ turn, message, settings, replies, messageIds });
	} finally {
		if (activeTurn === turn) activeTurn = null;
	}
}

function lockActivePanes(): void {
	for (const paneId of getActivePaneIds()) {
		if (lockedPanes[paneId]) continue;
		const model = getSelectedModel(paneId);
		if (!model) continue;
		lockedPanes[paneId] = true;
		lockedModelNames[paneId] = model.name;
	}
}

async function streamTurn({ text, filled }: OutgoingMessage): Promise<PaneTurn[] | null> {
	const panes: PaneTurn[] = [];
	let anyPaneFailed = false;

	for (const paneId of getActivePaneIds()) {
		const modelId = selectedModels[paneId];
		if (!modelId) continue;

		const messages = getMessages(paneId);
		const startIndex = messages.length;
		const chat = createChat({
			paneId,
			modelId,
			messages,
			onFailure: () => (anyPaneFailed = true)
		});
		chatInstances[paneId] = chat;
		panes.push({ modelId, chat, startIndex });
	}

	const metadata = filled && { filled };
	await Promise.all(panes.map(({ chat }) => chat.sendMessage({ text, metadata })));
	return anyPaneFailed ? null : panes;
}

function getTurnMessages({ chat, startIndex }: PaneTurn): ChatMessage[] {
	return chat.messages.slice(startIndex);
}

function collectReplies(panes: PaneTurn[]): ReplyPayload[] | null {
	const replies: ReplyPayload[] = [];

	for (const pane of panes) {
		const reply = getTurnMessages(pane).at(-1);
		if (reply?.role !== 'assistant') return null;

		replies.push({
			modelId: pane.modelId,
			content: extractTextFromMessage(reply),
			inputTokens: reply.metadata?.inputTokens ?? null,
			outputTokens: reply.metadata?.outputTokens ?? null,
			ttftMs: reply.metadata?.ttftMs ?? null,
			totalLatencyMs: reply.metadata?.totalLatencyMs ?? null,
			finishReason: reply.metadata?.finishReason ?? null
		});
	}

	return replies;
}

// If the user leaves during a save, the turn still goes to its own chat and the open one is kept.
async function saveTurn(turnToSave: TurnToSave): Promise<void> {
	const projectId = openProjectId;
	if (!projectId) return;
	savingTurns.set(turnToSave.turn, projectId);
	try {
		await saveTurnTo(projectId, turnToSave);
	} finally {
		savingTurns.delete(turnToSave.turn);
	}
}

async function saveTurnTo(projectId: string, turnToSave: TurnToSave): Promise<void> {
	const { turn, message, replies, messageIds } = turnToSave;
	const conversationId = currentConversationId ?? (await createConversation(projectId, turnToSave));
	if (!conversationId) return;

	const saved = await safeRequestJson<SavedTurn>(`/api/conversations/${conversationId}/messages`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...toSavePayload(message), responses: replies })
	});
	if (!saved.ok) {
		reportUnsavedTurn(turn, saved.error);
		return;
	}
	refreshConversations(projectId);
	if (activeTurn !== turn) return;

	for (const id of messageIds) savedMessageIds.add(id);
	turnMessageIds = [...turnMessageIds, saved.data.id];
}

// The server fills in the template itself, so the saved text can't disagree with it.
function toSavePayload({ text, filled }: OutgoingMessage): FilledTemplate | { content: string } {
	return filled ?? { content: text };
}

async function createConversation(
	projectId: string,
	{ turn, settings }: TurnToSave
): Promise<string | null> {
	const created = await safeRequestJson<Conversation>('/api/conversations', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ projectId, ...settings })
	});
	if (created.ok) {
		if (projectId === openProjectId) {
			const others = conversations.filter((c) => c.id !== created.data.id);
			conversations = [created.data, ...others];
			markSystemPromptSaved(settings.systemPrompt);
		}
		if (activeTurn === turn) currentConversationId = created.data.id;
		return created.data.id;
	}
	reportUnsavedTurn(turn, created.error);
	return null;
}

function reportUnsavedTurn(turn: symbol, error: unknown): void {
	const subject = activeTurn === turn ? 'Message' : 'A message in another chat was';
	globalError = `${subject} not saved: ${formatErrorForUi(error)}`;
}

export function stopStreaming(paneId: PaneId): void {
	chatInstances[paneId]?.stop();
}

export function stopAllStreaming(): void {
	activeTurn = null;
	for (const paneId of getActivePaneIds()) {
		chatInstances[paneId]?.stop();
	}
}

// A finished turn may still be saving. Stopping it as well would mark a saved turn "Not saved".
export function leavePlayground(): void {
	closePanel();
	if (getIsAnyLoading()) stopAllStreaming();
}

export function clearMessages(): void {
	for (const paneId of getActivePaneIds()) {
		if (chatInstances[paneId]) chatInstances[paneId]!.messages = [];
	}
}

export function startNewChat(): void {
	currentView = Symbol();
	clearChat();
	startNewSetup();
}

export function requestNewChat(): void {
	currentView = Symbol();
	if (!wouldLoseSystemPrompt(DEFAULT_SYSTEM_PROMPT)) return startNewChat();
	ask({ title: 'Clear your system prompt?', confirmLabel: 'Clear', onConfirm: startNewChat });
}

// For the settings panel, where the user can see the setup and wants to change it.
export function startNewChatWithSameSetup(): void {
	currentView = Symbol();
	clearChat();
	continueInNewChat();
}

function clearChatKeepingPanes(): void {
	const hadThirdPane = thirdPaneActive;
	currentView = Symbol();
	clearChat();
	// clearChat() goes back to two panes, but pane 3 still has its model.
	thirdPaneActive = hadThirdPane;
}

// onStart runs once the test case is filled in, after the user has agreed to lose any text.
export function requestScenario(
	opened: OpenedScenario,
	{ onStart, focusOnCancel }: { onStart: () => void; focusOnCancel?: HTMLElement }
): void {
	const start = () => {
		clearChatKeepingPanes();
		fillScenario(opened);
		placeScenarioModels();
		onStart();
	};
	if (!wouldOpeningLoseText(opened.scenario)) return start();
	// A chat that is still loading must not open behind the question.
	currentView = Symbol();
	ask({
		title: 'Replace your current text?',
		confirmLabel: 'Replace',
		onConfirm: start,
		focusOnCancel
	});
}

function getFirstToRepeat(): RepeatedMessage | null {
	const first = getFirstRequest();
	if (!first) return null;
	return {
		template: first.text,
		values: getFirstFilled()?.values ?? {},
		isPlainText: !first.isTemplate,
		isSaved: getFirstSavedMessageId() !== null
	};
}

type RepeatOptions = { onStart: () => void; keepsPanel: boolean; focusOnConfirm?: HTMLElement };

function requestRepeat(repeated: RepeatedMessage, options: RepeatOptions): void {
	const { onStart, keepsPanel, focusOnConfirm } = options;
	const start = () => {
		clearChatKeepingPanes();
		repeatMessage(repeated, { keepsPanel });
		onStart();
	};
	if (!wouldRepeatingLoseText(repeated)) return start();
	// A chat that is still loading must not open behind the question.
	currentView = Symbol();
	ask({
		title: 'Replace your current text?',
		confirmLabel: 'Replace',
		onConfirm: start,
		focusOnConfirm
	});
}

// onStart runs once the new chat is ready, after the user has agreed to lose any text.
export function requestOtherValues(onStart: () => void): void {
	const first = getFirstToRepeat();
	if (!first || !getFirstFilled() || !canTryOtherValues()) return;
	requestRepeat(first, { onStart, keepsPanel: false });
}

// For the settings panel. After a test case, the first message and its values come back too, so the
// user can try another fix.
export function requestNewChatWithSameSetup(focusAfter?: HTMLElement): void {
	const first = getSource() && getFirstToRepeat();
	const onStart = () => focusAfter?.focus();
	if (first) return requestRepeat(first, { onStart, keepsPanel: true, focusOnConfirm: focusAfter });
	startNewChatWithSameSetup();
	onStart();
}

function clearChat(): void {
	stopAllStreaming();
	currentConversationId = null;
	turnMessageIds = [];
	savedMessageIds.clear();
	turnsShowingValues.clear();
	// Clear all panes including 3
	for (const paneId of [1, 2, 3] as PaneId[]) {
		if (chatInstances[paneId]) chatInstances[paneId]!.messages = [];
		lockedPanes[paneId] = false;
		lockedModelNames[paneId] = '';
	}
	replaceUnlistedModels();
	thirdPaneActive = false;
	clearEvaluations();
}

// Conversation state
let currentConversationId = $state<string | null>(null);
let conversations = $state<ConversationSummary[]>([]);
// The list request still waiting for an answer. Answers to any other request are out of date.
let listRequest: symbol | null = null;
// DB UUIDs for each user-message turn (index = turn index, 0-based)
let turnMessageIds = $state<string[]>([]);

export function getCurrentConversationId(): string | null {
	return currentConversationId;
}

export function getTurnMessageIds(): string[] {
	return turnMessageIds;
}

export function getSavedChatTexts(): ChatTexts {
	const savedTexts = (paneId: PaneId, role: ChatMessage['role']): string[] =>
		getMessages(paneId)
			.filter((m) => m.role === role && savedMessageIds.has(m.id))
			.map(extractTextFromMessage);

	return {
		systemPrompt: currentConversationId === null ? '' : getSystemPrompt(),
		requests: savedTexts(1, 'user'),
		replies: getActivePaneIds().flatMap((paneId) => savedTexts(paneId, 'assistant'))
	};
}

export function getConversations(): ConversationSummary[] {
	return conversations;
}

export function openProject(projectId: string, projectConversations: ConversationSummary[]): void {
	openProjectId = projectId;
	conversations = projectConversations;
	listRequest = null;
	resetSetup();
	startNewChat();
	clearErrors();
	if (staleProjectIds.delete(projectId)) fetchConversations();
}

export function isProjectBusy(): boolean {
	return activeTurn !== null || [...savingTurns.values()].some((id) => id === openProjectId);
}

function refreshConversations(projectId: string): void {
	if (projectId === openProjectId) fetchConversations();
	else staleProjectIds.add(projectId);
}

export async function fetchConversations(): Promise<void> {
	const request = Symbol();
	listRequest = request;
	const result = await safeRequestJson<ConversationSummary[]>(
		`/api/conversations?projectId=${openProjectId}`
	);
	if (listRequest !== request) return;
	listRequest = null;
	if (result.ok) {
		conversations = result.data.filter((c) => c && c.id);
		return;
	}
	globalError = `Failed to load conversations: ${formatErrorForUi(result.error)}`;
}

export async function loadConversation(id: string): Promise<void> {
	const view = Symbol();
	currentView = view;
	// Reloading would stop the replies, or miss the turn being saved.
	if (id === currentConversationId && getIsTurnInProgress()) return;
	clearErrors();
	const result = await safeRequestJson<ConversationWithMessages>(`/api/conversations/${id}`);
	if (currentView !== view) return;
	if (!result.ok) {
		globalError = `Failed to load conversation: ${formatErrorForUi(result.error)}`;
		return;
	}

	const conversation = result.data;
	const show = () => {
		if (currentView === view) showConversation(conversation);
	};
	if (!wouldLoseSystemPrompt(conversation.systemPrompt)) return show();
	ask({ title: 'Replace your current text?', confirmLabel: 'Replace', onConfirm: show });
}

function toSavedMetadata({ template, variableValues }: SavedTurn): MessageMetadata | undefined {
	if (!template || !variableValues) return undefined;
	return { filled: { template, values: variableValues } };
}

function showConversation(conversation: ConversationWithMessages): void {
	try {
		stopAllStreaming();
		currentConversationId = conversation.id;
		showChatSetup(conversation);
		turnMessageIds = conversation.messages.map((m) => m.id);

		// Hydrate the latest evaluation
		clearEvaluations();
		setConversationJudgeModelId(conversation.judgeModelId ?? null);
		setLatestRun(conversation.latestEvaluation);

		// Unlock all panes before loading
		for (const paneId of [1, 2, 3] as PaneId[]) {
			lockedPanes[paneId] = false;
			lockedModelNames[paneId] = '';
		}

		// A half-saved turn is missing panes, so take them from the first turn with the most replies
		const paneReplies = conversation.messages.reduce<AssistantResponse[]>(
			(most, { assistantResponses }) =>
				assistantResponses.length > most.length ? assistantResponses : most,
			[]
		);
		thirdPaneActive = paneReplies.length >= 3;
		const panesToHydrate = getActivePaneIds();

		for (const paneId of panesToHydrate) {
			const reply = paneReplies[paneId - 1];
			if (!reply) continue;
			selectedModels[paneId] = reply.modelId;
			lockedPanes[paneId] = true;
			lockedModelNames[paneId] = reply.modelName;
		}
		replaceUnlistedModels();

		savedMessageIds.clear();
		turnsShowingValues.clear();
		for (const msg of conversation.messages) {
			savedMessageIds.add(msg.id);
			for (const response of msg.assistantResponses) savedMessageIds.add(response.id);
		}

		// Hydrate messages into chat instances for each pane
		for (const paneId of panesToHydrate) {
			const modelId = selectedModels[paneId];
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
					parts: [{ type: 'text', text: textContent }],
					metadata: toSavedMetadata(msg)
				});

				const assistantResponse = msg.assistantResponses.find((r) => r.modelId === modelId);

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
							totalLatencyMs: assistantResponse.totalLatencyMs ?? undefined,
							finishReason: assistantResponse.finishReason ?? undefined
						}
					});
				}
			}

			// Create new chat instance with hydrated messages
			chatInstances[paneId] = createChat({ paneId, modelId, messages: hydratedMessages });
		}
	} catch (e) {
		globalError = `Failed to hydrate conversation: ${formatErrorForUi(e)}`;
	}
}

export async function deleteConversation(id: string): Promise<void> {
	clearErrors();
	const projectId = openProjectId;
	const result = await safeRequestJson<void>(`/api/conversations/${id}`, { method: 'DELETE' });
	if (!result.ok) {
		globalError = `Failed to delete conversation: ${formatErrorForUi(result.error)}`;
		return;
	}
	conversations = conversations.filter((c) => c.id !== id);
	if (projectId && projectId !== openProjectId) staleProjectIds.add(projectId);
	// The waiting answer may still list the deleted chat, so ask again.
	else if (listRequest) fetchConversations();
	// Not startNewChat(), which would also cancel a chat the user has since asked to open.
	if (currentConversationId !== id) return;
	clearChat();
	startNewSetup();
}
