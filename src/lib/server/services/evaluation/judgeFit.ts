import { getLmStudioContext, getOllamaMaxContext } from '$lib/server/services/models/contextSize';
import {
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

export async function fitJudge(input: {
	prompt: string;
	judgeModelId: string;
	limits: EvalLimits;
	signal: AbortSignal;
}): Promise<JudgeFit> {
	const kind = judgeKind(input.judgeModelId);
	const limit = input.limits[kind];
	const inputTokens = estimateTokens(input.prompt);

	const { needed, status } = checkLimit({ inputTokens, kind, limit });
	if (status === 'over') {
		return {
			ok: false,
			message: `${overLimitMessage({ needed, limit, kind })} ${OVER_LIMIT_ADVICE[kind]}`
		};
	}

	const maximum = await getModelContext(input.judgeModelId, input.signal);
	const contextSize = Math.min(maximum ?? limit, limit);
	const modelCheck = checkLimit({ inputTokens, kind, limit: contextSize });
	if (modelCheck.status === 'over') {
		const message = input.judgeModelId.startsWith(LMSTUDIO_PREFIX)
			? `This model is loaded with ${formatLimit(contextSize)} tokens, but this chat needs about ${formatNeeded(needed)}. Reload it in LM Studio with a larger context.`
			: `${input.judgeModelId.slice(OLLAMA_PREFIX.length)} can hold ${formatLimit(contextSize)} tokens, but this chat needs about ${formatNeeded(modelCheck.needed)}. Choose another judge or start a new chat.`;
		return { ok: false, message };
	}

	return {
		ok: true,
		contextSize,
		maxOutputTokens: replyTokens(kind, contextSize),
		contextUnknown: maximum === null && input.judgeModelId.startsWith(LMSTUDIO_PREFIX)
	};
}

async function getModelContext(
	judgeModelId: string,
	signal: AbortSignal
): Promise<number | null> {
	if (judgeModelId.startsWith(OLLAMA_PREFIX)) {
		return getOllamaMaxContext(judgeModelId.slice(OLLAMA_PREFIX.length), signal);
	}
	if (judgeModelId.startsWith(LMSTUDIO_PREFIX)) {
		return getLmStudioContext(judgeModelId.slice(LMSTUDIO_PREFIX.length), signal);
	}
	return null;
}
