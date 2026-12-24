import { getOllamaMaxContext } from '$lib/server/services/models/contextSize';
import {
	checkLimit,
	estimateTokens,
	formatLimit,
	formatNeeded,
	judgeKind,
	replyTokens,
	type EvalLimits,
	type JudgeKind
} from '$lib/utils/evaluationLimit';

export type JudgeFit =
	| { ok: true; contextSize: number; maxOutputTokens: number }
	| { ok: false; message: string };

const OLLAMA_PREFIX = 'ollama:';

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
			message: `This chat needs about ${formatNeeded(needed)} tokens, over the ${formatLimit(limit)} limit for ${kind} judges. ${OVER_LIMIT_ADVICE[kind]}`
		};
	}

	const allowed: JudgeFit = {
		ok: true,
		contextSize: limit,
		maxOutputTokens: replyTokens(kind, limit)
	};
	if (!input.judgeModelId.startsWith(OLLAMA_PREFIX)) return allowed;

	const modelName = input.judgeModelId.slice(OLLAMA_PREFIX.length);
	const maximum = await getOllamaMaxContext(modelName, input.signal);
	if (maximum === null || maximum >= limit) return allowed;

	const modelCheck = checkLimit({ inputTokens, kind, limit: maximum });
	if (modelCheck.status === 'over') {
		return {
			ok: false,
			message: `${modelName} can hold ${formatLimit(maximum)} tokens, but this chat needs about ${formatNeeded(modelCheck.needed)}. Choose another judge or start a new chat.`
		};
	}
	return { ok: true, contextSize: maximum, maxOutputTokens: replyTokens(kind, maximum) };
}
