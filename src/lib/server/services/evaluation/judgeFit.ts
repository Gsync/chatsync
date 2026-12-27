import { getLmStudioContext, getOllamaMaxContext } from '$lib/server/services/models/contextSize';
import {
	CLOUD_JUDGE_ADVICE,
	SYSTEM_PROMPT_ADVICE,
	checkLimit,
	estimateTokens,
	formatLimit,
	formatNeeded,
	judgeKind,
	overLimitMessage,
	replyTokens,
	type EvalLimits,
	type JudgeKind
} from '$lib/utils/evaluationLimit';

export type JudgeFit =
	| { ok: true; contextSize: number; maxOutputTokens: number; contextUnknown: boolean }
	| { ok: false; message: string };

const OLLAMA_PREFIX = 'ollama:';
const LMSTUDIO_PREFIX = 'lmstudio:';

const OVER_LIMIT_ADVICE: Record<JudgeKind, string> = {
	local: 'Choose a cloud judge or start a new chat.',
	cloud: 'Start a new chat.'
};

// Used when the system prompt alone is too long, because a new chat with the same one is too long as well.
const LONG_SYSTEM_PROMPT_ADVICE: Record<JudgeKind, string> = {
	local: `${SYSTEM_PROMPT_ADVICE} ${CLOUD_JUDGE_ADVICE}`,
	cloud: SYSTEM_PROMPT_ADVICE
};

export async function fitJudge(input: {
	prompt: string;
	promptWithoutTurns: string;
	judgeModelId: string;
	limits: EvalLimits;
	signal: AbortSignal;
}): Promise<JudgeFit> {
	const kind = judgeKind(input.judgeModelId);
	const limit = input.limits[kind];
	const inputTokens = estimateTokens(input.prompt);

	const fixedTokens = estimateTokens(input.promptWithoutTurns);
	const isOverWithoutTurns = (size: number): boolean =>
		checkLimit({ inputTokens: fixedTokens, kind, limit: size }).status === 'over';

	const { needed, status } = checkLimit({ inputTokens, kind, limit });
	if (status === 'over') {
		const advice = isOverWithoutTurns(limit) ? LONG_SYSTEM_PROMPT_ADVICE : OVER_LIMIT_ADVICE;
		return {
			ok: false,
			message: `${overLimitMessage({ needed, limit, kind })} ${advice[kind]}`
		};
	}

	const maximum = await getModelContext(input.judgeModelId, input.signal);
	const contextSize = Math.min(maximum ?? limit, limit);
	const modelCheck = checkLimit({ inputTokens, kind, limit: contextSize });
	if (modelCheck.status === 'over') {
		const alternative = isOverWithoutTurns(contextSize)
			? 'shorten the system prompt in a new chat'
			: 'start a new chat';
		const message = input.judgeModelId.startsWith(LMSTUDIO_PREFIX)
			? `This model is loaded with ${formatLimit(contextSize)} tokens, but this chat needs about ${formatNeeded(needed)}. Reload it in LM Studio with a larger context.`
			: `${input.judgeModelId.slice(OLLAMA_PREFIX.length)} can hold ${formatLimit(contextSize)} tokens, but this chat needs about ${formatNeeded(modelCheck.needed)}. Choose another judge or ${alternative}.`;
		return { ok: false, message };
	}

	return {
		ok: true,
		contextSize,
		maxOutputTokens: replyTokens(kind, contextSize),
		contextUnknown: maximum === null && input.judgeModelId.startsWith(LMSTUDIO_PREFIX)
	};
}

async function getModelContext(judgeModelId: string, signal: AbortSignal): Promise<number | null> {
	if (judgeModelId.startsWith(OLLAMA_PREFIX)) {
		return getOllamaMaxContext(judgeModelId.slice(OLLAMA_PREFIX.length), signal);
	}
	if (judgeModelId.startsWith(LMSTUDIO_PREFIX)) {
		return getLmStudioContext(judgeModelId.slice(LMSTUDIO_PREFIX.length), signal);
	}
	return null;
}
