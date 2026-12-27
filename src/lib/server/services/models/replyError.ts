import { isPromptTooLongError } from '$lib/server/services/evaluation/promptTooLong';

const CHAT_TOO_LONG =
	'This chat is too long for this model. Start a new chat. If this happens again, shorten the system prompt.';

function messageOf(error: unknown): string {
	if (error instanceof Error) return error.message;
	return typeof error === 'string' ? error : JSON.stringify(error);
}

export function describeReplyError(error: unknown): string {
	return isPromptTooLongError(error) ? CHAT_TOO_LONG : messageOf(error);
}
