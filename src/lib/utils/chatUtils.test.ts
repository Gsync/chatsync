import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FilledTemplate } from './variables';
import {
	generateLocalId,
	extractTextFromMessage,
	extractApiErrorMessage,
	formatModelErrorForUi,
	selectMessagesToSend,
	toChatRequest
} from './chatUtils';

beforeEach(() => {
	vi.restoreAllMocks();
});

describe('generateLocalId', () => {
	it('returns a UUID string when crypto.randomUUID is available', () => {
		const id = generateLocalId();
		expect(typeof id).toBe('string');
		expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
	});

	it('returns a fallback ID when crypto.randomUUID throws', () => {
		const orig = crypto.randomUUID;
		crypto.randomUUID = () => {
			throw new Error('not supported');
		};
		try {
			const id = generateLocalId();
			expect(typeof id).toBe('string');
			expect(id.length).toBeGreaterThan(0);
			expect(id).toContain('-');
		} finally {
			crypto.randomUUID = orig;
		}
	});
});

describe('extractTextFromMessage', () => {
	it('extracts text from text parts', () => {
		const msg = {
			parts: [
				{ type: 'text', text: 'hello ' },
				{ type: 'text', text: 'world' }
			]
		};
		expect(extractTextFromMessage(msg)).toBe('hello world');
	});

	it('ignores non-text parts', () => {
		const msg = {
			parts: [
				{ type: 'text', text: 'hello' },
				{ type: 'image', url: 'http://example.com' }
			]
		};
		expect(extractTextFromMessage(msg)).toBe('hello');
	});

	it('returns empty string when parts is undefined', () => {
		expect(extractTextFromMessage({})).toBe('');
	});

	it('returns empty string when no text parts exist', () => {
		const msg = { parts: [{ type: 'image', url: 'x' }] };
		expect(extractTextFromMessage(msg)).toBe('');
	});
});

describe('extractApiErrorMessage', () => {
	it('returns null for plain non-JSON text', () => {
		expect(extractApiErrorMessage('some plain error')).toBeNull();
	});

	it('extracts message from JSON with ok: false and error.message', () => {
		const json = JSON.stringify({ ok: false, error: { message: 'Rate limit exceeded' } });
		expect(extractApiErrorMessage(json)).toBe('Rate limit exceeded');
	});

	it('extracts top-level message from JSON object', () => {
		const json = JSON.stringify({ message: 'Something failed' });
		expect(extractApiErrorMessage(json)).toBe('Something failed');
	});

	it('extracts JSON embedded in surrounding text', () => {
		const raw = `Error: {"ok":false,"error":{"message":"API key invalid"}}`;
		expect(extractApiErrorMessage(raw)).toBe('API key invalid');
	});

	it('returns null for empty string', () => {
		expect(extractApiErrorMessage('')).toBeNull();
	});

	it('returns null for whitespace-only message in JSON', () => {
		const json = JSON.stringify({ message: '   ' });
		expect(extractApiErrorMessage(json)).toBeNull();
	});

	it('returns null for JSON with ok: false but no error message', () => {
		const json = JSON.stringify({ ok: false, error: {} });
		expect(extractApiErrorMessage(json)).toBeNull();
	});

	it('prefers ok:false error.message over top-level message', () => {
		const json = JSON.stringify({
			ok: false,
			error: { message: 'nested error' },
			message: 'top level'
		});
		expect(extractApiErrorMessage(json)).toBe('nested error');
	});

	it('handles JSON arrays gracefully (returns null)', () => {
		expect(extractApiErrorMessage('[1,2,3]')).toBeNull();
	});
});

describe('formatModelErrorForUi', () => {
	it('returns friendly message for Ollama connection errors', () => {
		const err = new Error('fetch failed');
		const result = formatModelErrorForUi('ollama:llama3', err);
		expect(result).toBe('Ollama is not running. Start it (e.g. `ollama serve`) and try again.');
	});

	it('returns friendly message for Ollama ECONNREFUSED', () => {
		const err = new Error('connect ECONNREFUSED 127.0.0.1:11434');
		const result = formatModelErrorForUi('ollama:llama3', err);
		expect(result).toBe('Ollama is not running. Start it (e.g. `ollama serve`) and try again.');
	});

	it('returns friendly message for LM Studio connection errors', () => {
		const err = new Error('fetch failed');
		const result = formatModelErrorForUi('lmstudio:model-x', err);
		expect(result).toBe('LM Studio is not running. Start it and load a model, then try again.');
	});

	it('returns friendly message for LM Studio network error', () => {
		const err = new Error('network error');
		const result = formatModelErrorForUi('lmstudio:model-x', err);
		expect(result).toBe('LM Studio is not running. Start it and load a model, then try again.');
	});

	it('returns raw error for non-local providers', () => {
		const err = new Error('fetch failed');
		const result = formatModelErrorForUi('deepseek:chat', err);
		expect(result).toBe('fetch failed');
	});

	it('returns raw error for Ollama with non-connection errors', () => {
		const err = new Error('model not found');
		const result = formatModelErrorForUi('ollama:llama3', err);
		expect(result).toBe('model not found');
	});

	it('extracts API error message from JSON error strings', () => {
		const err = new Error('{"ok":false,"error":{"message":"quota exceeded"}}');
		const result = formatModelErrorForUi('deepseek:chat', err);
		expect(result).toBe('quota exceeded');
	});
});

describe('selectMessagesToSend', () => {
	const messages = ['u1', 'a1', 'u2', 'a2', 'u3'].map((id) => ({ id }));

	it('keeps saved messages and the one being sent', () => {
		const result = selectMessagesToSend(messages, new Set(['u1', 'a1']));

		expect(result.map((m) => m.id)).toEqual(['u1', 'a1', 'u3']);
		expect(messages).toHaveLength(5);
	});

	it('sends a first message when nothing is saved', () => {
		expect(selectMessagesToSend([{ id: 'u1' }], new Set())).toEqual([{ id: 'u1' }]);
	});
});

describe('toChatRequest', () => {
	type Sent = { id: string; metadata?: { inputTokens?: number; filled?: FilledTemplate } };
	const reply: Sent = { id: 'a1', metadata: { inputTokens: 5 } };

	it('leaves messages without variables exactly as they were', () => {
		const messages: Sent[] = [{ id: 'u1' }, reply];
		expect(toChatRequest(messages)).toStrictEqual({ messages });
	});

	it('removes the template and values, and says that variables were used', () => {
		const filled = { template: 'Hi {{a}}', values: { a: 'Ana' } };
		const messages: Sent[] = [{ id: 'u1', metadata: { filled } }, reply];
		expect(toChatRequest(messages)).toEqual({
			messages: [{ id: 'u1' }, reply],
			usesVariables: true
		});
		expect(messages[0].metadata).toEqual({ filled });
	});
});
