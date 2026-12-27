import type { ModelOption } from '$lib/types/models';
import {
	checkLimit,
	CLOUD_JUDGE_ADVICE,
	estimateChatTokens,
	formatLimit,
	formatNeeded,
	judgeKind,
	overLimitMessage,
	SYSTEM_PROMPT_ADVICE,
	type ChatTexts,
	type EvalLimits,
	type JudgeKind,
	type LimitCheck
} from './evaluationLimit';

export type JudgeAvailability = {
	warning: string | null;
	earlyNote: string | null;
	disabledReasons: Partial<Record<JudgeKind, string>>;
	blockedReason: string | null;
};

// systemPromptStatus is the status of a chat with this system prompt and no messages yet.
type KindCheck = LimitCheck & {
	kind: JudgeKind;
	limit: number;
	systemPromptStatus: LimitCheck['status'];
};

const CLOUD_NOTICE = 'Cloud judges receive this whole chat, including replies from local models.';

export function getJudgeAvailability(input: {
	chat: ChatTexts;
	limits: EvalLimits;
	models: ModelOption[];
	judgeModelId: string | null;
}): JudgeAvailability {
	const inputTokens = estimateChatTokens(input.chat);
	const systemPromptTokens = estimateChatTokens({ ...input.chat, requests: [], replies: [] });
	const kinds = new Set(input.models.map((model) => judgeKind(model.id)));
	const checks = [...kinds].map((kind): KindCheck => {
		const limit = input.limits[kind];
		const systemPromptCheck = checkLimit({ inputTokens: systemPromptTokens, kind, limit });
		return {
			...checkLimit({ inputTokens, kind, limit }),
			kind,
			limit,
			systemPromptStatus: systemPromptCheck.status
		};
	});
	const over = checks.filter((check) => check.status === 'over');
	const fitting = checks.filter((check) => check.status !== 'over');
	const disabledReasons: JudgeAvailability['disabledReasons'] = Object.fromEntries(
		over.map((check) => [check.kind, disabledReason(check, fitting)])
	);

	return {
		warning: limitWarning(checks, input.judgeModelId),
		earlyNote: earlyNote(checks, input.judgeModelId),
		disabledReasons,
		blockedReason: fitting.length ? null : (disabledReasons.cloud ?? disabledReasons.local ?? null)
	};
}

function disabledReason(check: KindCheck, [alternative]: KindCheck[]): string {
	if (check.systemPromptStatus === 'over') {
		const other = alternative ? ` You can also choose a ${alternative.kind} judge.` : '';
		return `${overLimitMessage(check)} ${SYSTEM_PROMPT_ADVICE}${other}`;
	}
	const advice = alternative
		? `Choose a ${alternative.kind} judge or start a new chat.`
		: 'Start a new chat to evaluate again.';
	return `${overLimitMessage(check)} ${advice}`;
}

function limitWarning(checks: KindCheck[], judgeModelId: string | null): string | null {
	if (!judgeModelId) return null;
	const chosen = checks.find((check) => check.kind === judgeKind(judgeModelId));
	if (chosen?.status !== 'warning') return null;

	const advice =
		chosen.systemPromptStatus === 'ok'
			? 'Start a new chat soon to keep evaluating.'
			: SYSTEM_PROMPT_ADVICE;
	const warning = `This chat is using about ${formatNeeded(chosen.needed)} of the ${formatLimit(chosen.limit)} tokens available for evaluation. ${advice}`;
	const cloudFits = checks.some((check) => check.kind === 'cloud' && check.status !== 'over');
	return chosen.kind === 'local' && cloudFits ? `${warning} ${CLOUD_JUDGE_ADVICE}` : warning;
}

function earlyNote(checks: KindCheck[], judgeModelId: string | null): string | null {
	const localIsLong = checks.some((check) => check.kind === 'local' && check.status === 'warning');
	return localIsLong && !judgeModelId ? 'Getting long for local judges' : null;
}

export function isJudgeOverLimit(availability: JudgeAvailability, modelId: string): boolean {
	return availability.disabledReasons[judgeKind(modelId)] !== undefined;
}

export function getJudgePickerNotes(
	{ disabledReasons }: JudgeAvailability,
	models: ModelOption[]
): string[] {
	const hasCloud = models.some((model) => judgeKind(model.id) === 'cloud');
	return [...Object.values(disabledReasons), ...(hasCloud ? [CLOUD_NOTICE] : [])];
}
