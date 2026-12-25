import type { ModelOption } from '$lib/types/models';
import {
	checkLimit,
	formatLimit,
	formatNeeded,
	judgeKind,
	overLimitMessage,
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

type KindCheck = LimitCheck & { kind: JudgeKind; limit: number };

const CLOUD_NOTICE = 'Cloud judges receive this whole chat, including replies from local models.';

export function getJudgeAvailability(input: {
	inputTokens: number;
	limits: EvalLimits;
	models: ModelOption[];
	judgeModelId: string | null;
}): JudgeAvailability {
	const kinds = new Set(input.models.map((model) => judgeKind(model.id)));
	const checks = [...kinds].map((kind): KindCheck => {
		const limit = input.limits[kind];
		return { ...checkLimit({ inputTokens: input.inputTokens, kind, limit }), kind, limit };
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
		blockedReason: fitting.length
			? null
			: (disabledReasons.cloud ?? disabledReasons.local ?? null)
	};
}

function disabledReason(check: KindCheck, [alternative]: KindCheck[]): string {
	const advice = alternative
		? `Choose a ${alternative.kind} judge or start a new chat.`
		: 'Start a new chat to evaluate again.';
	return `${overLimitMessage(check)} ${advice}`;
}

function limitWarning(checks: KindCheck[], judgeModelId: string | null): string | null {
	if (!judgeModelId) return null;
	const chosen = checks.find((check) => check.kind === judgeKind(judgeModelId));
	if (chosen?.status !== 'warning') return null;

	const warning = `This chat is using about ${formatNeeded(chosen.needed)} of the ${formatLimit(chosen.limit)} tokens available for evaluation. Start a new chat soon to keep evaluating.`;
	const cloudFits = checks.some((check) => check.kind === 'cloud' && check.status !== 'over');
	return chosen.kind === 'local' && cloudFits
		? `${warning} You can also choose a cloud judge.`
		: warning;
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
