export type JudgeKind = 'local' | 'cloud';
export type EvalLimits = Record<JudgeKind, number>;
export type SavedEvalLimits = Record<JudgeKind, number | null>;
export type ChatTexts = { systemPrompt: string; requests: string[]; replies: string[] };
export type LimitCheck = { needed: number; status: 'ok' | 'warning' | 'over' };

export const DEFAULT_EVAL_LIMITS: EvalLimits = { local: 16_000, cloud: 100_000 };
export const MIN_EVAL_LIMIT = 8_000;

const MAX_EVAL_LIMITS: EvalLimits = {
	// Ollama reserves memory for the whole limit, however short the chat is.
	local: 32_000,
	// The largest value a Postgres integer column holds.
	cloud: 2_147_483_647
};
const CHARS_PER_TOKEN = 3.5;
const INSTRUCTION_TOKENS = 1_000;
const WARNING_PERCENT = 80;
// Cloud reasoning models spend the same budget on thinking.
const MAX_REPLY_TOKENS: Record<JudgeKind, number> = { local: 4_000, cloud: 16_000 };

export const SYSTEM_PROMPT_ADVICE =
	'Shorten the system prompt in a new chat, or raise the limit in Settings.';
export const CLOUD_JUDGE_ADVICE = 'You can also choose a cloud judge.';

export function resolveEvalLimits(saved: SavedEvalLimits | null): EvalLimits {
	return {
		local: Math.min(saved?.local ?? DEFAULT_EVAL_LIMITS.local, MAX_EVAL_LIMITS.local),
		cloud: saved?.cloud ?? DEFAULT_EVAL_LIMITS.cloud
	};
}

function isValidLimit(value: unknown, maximum: number): value is number | null {
	if (value === null) return true;
	if (typeof value !== 'number' || !Number.isInteger(value)) return false;
	return value >= MIN_EVAL_LIMIT && value <= maximum;
}

export function parseEvalLimits(input: unknown): SavedEvalLimits | null {
	if (!input || typeof input !== 'object') return null;
	const { local, cloud } = input as Partial<Record<JudgeKind, unknown>>;
	if (!isValidLimit(local, MAX_EVAL_LIMITS.local)) return null;
	if (!isValidLimit(cloud, MAX_EVAL_LIMITS.cloud)) return null;
	return {
		local: local === DEFAULT_EVAL_LIMITS.local ? null : local,
		cloud: cloud === DEFAULT_EVAL_LIMITS.cloud ? null : cloud
	};
}

export function judgeKind(modelId: string): JudgeKind {
	return /^(ollama|lmstudio):/.test(modelId) ? 'local' : 'cloud';
}

export function estimateTokens(text: string): number {
	return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function estimateChatTokens({ systemPrompt, requests, replies }: ChatTexts): number {
	return estimateTokens([systemPrompt, ...requests, ...replies].join('')) + INSTRUCTION_TOKENS;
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
