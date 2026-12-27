import { expect, it } from 'vitest';
import {
	checkLimit,
	DEFAULT_EVAL_LIMITS,
	estimateChatTokens,
	estimateTokens,
	formatLimit,
	formatNeeded,
	judgeKind,
	MIN_EVAL_LIMIT,
	parseEvalLimits,
	replyTokens,
	resolveEvalLimits
} from './evaluationLimit';

it('has a lower default for local judges', () => {
	expect(DEFAULT_EVAL_LIMITS).toEqual({ local: 16_000, cloud: 100_000 });
	expect(MIN_EVAL_LIMIT).toBe(8_000);
});

it.each([
	['ollama:gemma3:4b', 'local'],
	['lmstudio:qwen', 'local'],
	['google:gemini', 'cloud'],
	['openrouter:meta/llama', 'cloud']
])('treats %s as a %s judge', (modelId, kind) => {
	expect(judgeKind(modelId)).toBe(kind);
});

it('estimates one token per 3.5 characters, rounded up', () => {
	expect(estimateTokens('')).toBe(0);
	expect(estimateTokens('a'.repeat(35))).toBe(10);
	expect(estimateTokens('a'.repeat(36))).toBe(11);
});

it('counts the system prompt and each request once, plus the fixed allowance', () => {
	const chat = {
		systemPrompt: 's'.repeat(175),
		requests: ['q'.repeat(350)],
		replies: ['a'.repeat(700), 'b'.repeat(700), 'c'.repeat(700)]
	};
	expect(estimateChatTokens(chat)).toBe(50 + 100 + 600 + 1_000);
});

it.each([
	['local', 32_000, 4_000],
	['cloud', 100_000, 16_000],
	['cloud', 8_000, 4_000],
	['cloud', 8_001, 4_000]
] as const)('caps the reply of a %s judge with a limit of %i at %i', (kind, limit, tokens) => {
	expect(replyTokens(kind, limit)).toBe(tokens);
});

it.each([
	[25_599, 'ok'],
	[25_600, 'warning'],
	[32_000, 'warning'],
	[32_001, 'over']
] as const)('reports %i of 32,000 tokens as %s', (needed, status) => {
	const inputTokens = needed - 4_000;
	expect(checkLimit({ inputTokens, kind: 'local', limit: 32_000 })).toEqual({ needed, status });
});

it('rounds needed tokens up and limits to the nearest thousand', () => {
	expect(formatNeeded(32_100)).toBe('33k');
	expect(formatNeeded(32_000)).toBe('32k');
	expect(formatLimit(4_096)).toBe('4k');
	expect(formatLimit(100_000)).toBe('100k');
});

it('uses the default for every limit that is not saved', () => {
	expect(resolveEvalLimits(null)).toEqual(DEFAULT_EVAL_LIMITS);
	expect(resolveEvalLimits({ local: 24_000, cloud: null })).toEqual({
		local: 24_000,
		cloud: 100_000
	});
});

it('lowers a saved local limit that is over the maximum', () => {
	expect(resolveEvalLimits({ local: 100_000, cloud: 200_000 })).toEqual({
		local: 32_000,
		cloud: 200_000
	});
});

it('parses limits, treating a value equal to the default as not set', () => {
	expect(parseEvalLimits({ local: 16_000, cloud: 100_000 })).toEqual({ local: null, cloud: null });
	expect(parseEvalLimits({ local: 32_000, cloud: 8_000 })).toEqual({
		local: 32_000,
		cloud: 8_000
	});
	expect(parseEvalLimits({ local: 7_999, cloud: null })).toBeNull();
	expect(parseEvalLimits({ local: 32_001, cloud: null })).toBeNull();
});
