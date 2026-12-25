export type JudgeKind = 'local' | 'cloud';
export type EvalLimits = Record<JudgeKind, number>;
export type LimitCheck = { needed: number; status: 'ok' | 'warning' | 'over' };

export const DEFAULT_EVAL_LIMITS: EvalLimits = { local: 8_000, cloud: 100_000 };
export const MIN_EVAL_LIMIT = 8_000;

const CHARS_PER_TOKEN = 3.5;
const INSTRUCTION_TOKENS = 1_500;
const WARNING_PERCENT = 80;
// Cloud reasoning models spend the same budget on thinking.
const MAX_REPLY_TOKENS: Record<JudgeKind, number> = { local: 4_000, cloud: 16_000 };

export function judgeKind(modelId: string): JudgeKind {
	return /^(ollama|lmstudio):/.test(modelId) ? 'local' : 'cloud';
}

export function estimateTokens(text: string): number {
	return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function estimateChatTokens(chat: { requests: string[]; replies: string[] }): number {
	return estimateTokens([...chat.requests, ...chat.replies].join('')) + INSTRUCTION_TOKENS;
}

export function replyTokens(kind: JudgeKind, limit: number): number {
	return Math.min(MAX_REPLY_TOKENS[kind], Math.floor(limit / 2));
}

function limitStatus(needed: number, limit: number): LimitCheck['status'] {
	if (needed > limit) return 'over';
	return needed * 100 >= limit * WARNING_PERCENT ? 'warning' : 'ok';
}

export function checkLimit(input: {
	inputTokens: number;
	kind: JudgeKind;
	limit: number;
}): LimitCheck {
	const needed = input.inputTokens + replyTokens(input.kind, input.limit);
	return { needed, status: limitStatus(needed, input.limit) };
}

export function formatNeeded(tokens: number): string {
	return `${Math.ceil(tokens / 1000)}k`;
}

export function formatLimit(tokens: number): string {
	return `${Math.round(tokens / 1000)}k`;
}

export function overLimitMessage(input: {
	needed: number;
	limit: number;
	kind: JudgeKind;
}): string {
	return `This chat needs about ${formatNeeded(input.needed)} tokens, over the ${formatLimit(input.limit)} limit for ${input.kind} judges.`;
}
