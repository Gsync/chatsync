import { formatErrorForUi } from '$lib/utils/apiClient';
import type { FilledTemplate } from '$lib/utils/variables';

export function generateLocalId(): string {
	try {
		return crypto.randomUUID();
	} catch {
		return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
	}
}

export function extractTextFromMessage(message: {
	parts?: Array<{ type: string; text?: string }>;
}): string {
	return (
		message.parts
			?.filter((p): p is { type: 'text'; text: string } => p.type === 'text')
			.map((p) => p.text)
			.join('') ?? ''
	);
}

export function selectMessagesToSend<T extends { id: string }>(
	messages: T[],
	savedIds: ReadonlySet<string>
): T[] {
	return messages.filter((m, index) => index === messages.length - 1 || savedIds.has(m.id));
}

type SentMessage = { metadata?: { filled?: FilledTemplate } };

// The models get only the final text. Without variables, the request is the same as before them.
export function toChatRequest<T extends SentMessage>(
	messages: T[]
): { messages: T[]; usesVariables?: true } {
	if (!messages.some((m) => m.metadata?.filled)) return { messages };
	return {
		messages: messages.map((m) => (m.metadata?.filled ? { ...m, metadata: undefined } : m)),
		usesVariables: true
	};
}

export function extractApiErrorMessage(raw: string): string | null {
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

export function formatModelErrorForUi(modelId: string, error: unknown): string {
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
