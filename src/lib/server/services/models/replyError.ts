import { isPromptTooLongError } from '$lib/server/services/evaluation/promptTooLong';

const CHAT_TOO_LONG =
	'This chat is too long for this model. Start a new chat. If this happens again, shorten the system prompt, the message or its values.';

const TEMPERATURE_HINT =
	'This model may not accept this temperature. Start a new chat to change it.';

function messageOf(error: unknown): string {
	if (error instanceof Error) return error.message;
	return typeof error === 'string' ? error : JSON.stringify(error);
}

export function describeReplyError(error: unknown, temperature: number | null): string {
	if (isPromptTooLongError(error)) return CHAT_TOO_LONG;
	const message = messageOf(error);
	if (temperature === null) return message;
	return `${message}${/[.!?]$/.test(message) ? '' : '.'} ${TEMPERATURE_HINT}`;
}
