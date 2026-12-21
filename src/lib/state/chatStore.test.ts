import { beforeEach, expect, it, vi } from 'vitest';
import {
	getChatInstance,
	loadConversation,
	sendMessage as sendTurn,
	setAvailableModels,
	setInputValue,
	startNewChat,
	stopAllStreaming
} from './chatStore.svelte';

const { send, request } = vi.hoisted(() => ({
	send: vi.fn(),
	request: vi.fn()
}));

vi.mock('@ai-sdk/svelte', () => ({
	Chat: class {
		messages = [];
		sendMessage = send;
		stop = vi.fn();
	}
}));

vi.mock('$lib/utils/apiClient', () => ({ safeRequestJson: request }));

beforeEach(() => {
	vi.resetAllMocks();
	startNewChat();
	setAvailableModels([
		{ id: 'ollama:first', name: 'First', provider: 'ollama' },
		{ id: 'ollama:second', name: 'Second', provider: 'ollama' }
	]);
	request.mockResolvedValue({ ok: true, data: { id: 'other', messages: [] } });
});

it.each(['new chat', 'load conversation', 'stop'])('stops both panes on %s and skips interrupted saves', async (action) => {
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
});
