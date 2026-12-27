import { describe, expect, it } from 'vitest';
import type { ModelOption } from '$lib/types/models';
import {
	getJudgeAvailability,
	getJudgePickerNotes,
	isJudgeOverLimit,
	type JudgeAvailability
} from './judgeAvailability';

const LOCAL: ModelOption = { id: 'ollama:gemma3', name: 'gemma3', provider: 'ollama' };
const CLOUD: ModelOption = { id: 'google:gemini', name: 'Gemini', provider: 'google' };

const INSTRUCTIONS = 1_000;
const LOCAL_REPLY = 4_000;
const CLOUD_REPLY = 16_000;

const NOTHING: JudgeAvailability = {
	warning: null,
	earlyNote: null,
	disabledReasons: {},
	blockedReason: null
};

const textOf = (tokens: number): string => 'x'.repeat(tokens * 3.5);

function availability(
	inputTokens: number,
	models: ModelOption[],
	judgeModelId: string | null = null,
	systemPromptTokens = 0
): JudgeAvailability {
	const messageTokens = inputTokens - INSTRUCTIONS - systemPromptTokens;
	return getJudgeAvailability({
		chat: {
			systemPrompt: textOf(systemPromptTokens),
			requests: [textOf(messageTokens)],
			replies: []
		},
		limits: { local: 32_000, cloud: 100_000 },
		models,
		judgeModelId
	});
}

describe('at 80% of the limit', () => {
	const inputTokens = 26_000 - LOCAL_REPLY;

	it('warns when the chosen judge is local', () => {
		expect(availability(inputTokens, [LOCAL], LOCAL.id)).toEqual({
			...NOTHING,
			warning:
				'This chat is using about 26k of the 32k tokens available for evaluation. Start a new chat soon to keep evaluating.'
		});
	});

	it('also suggests a cloud judge when there is one', () => {
		expect(availability(inputTokens, [LOCAL, CLOUD], LOCAL.id).warning).toBe(
			'This chat is using about 26k of the 32k tokens available for evaluation. Start a new chat soon to keep evaluating. You can also choose a cloud judge.'
		);
	});

	it('does not suggest a cloud judge to someone who chose one', () => {
		expect(availability(85_000 - CLOUD_REPLY, [LOCAL, CLOUD], CLOUD.id).warning).toBe(
			'This chat is using about 85k of the 100k tokens available for evaluation. Start a new chat soon to keep evaluating.'
		);
	});

	it('does not warn when the chosen cloud judge has room', () => {
		expect(availability(inputTokens, [LOCAL, CLOUD], CLOUD.id)).toEqual(NOTHING);
	});

	it('shows an early note before a judge is chosen', () => {
		expect(availability(inputTokens, [LOCAL, CLOUD])).toEqual({
			...NOTHING,
			earlyNote: 'Getting long for local judges'
		});
	});

	it('shows no early note without local models', () => {
		expect(availability(inputTokens, [CLOUD])).toEqual(NOTHING);
	});
});

describe('over the limit', () => {
	const inputTokens = 35_000 - LOCAL_REPLY;

	it('disables only local judges when a cloud judge fits', () => {
		expect(availability(inputTokens, [LOCAL, CLOUD], LOCAL.id)).toEqual({
			...NOTHING,
			disabledReasons: {
				local:
					'This chat needs about 35k tokens, over the 32k limit for local judges. Choose a cloud judge or start a new chat.'
			}
		});
	});

	it('blocks evaluation when there are only local judges', () => {
		expect(availability(inputTokens, [LOCAL]).blockedReason).toBe(
			'This chat needs about 35k tokens, over the 32k limit for local judges. Start a new chat to evaluate again.'
		);
	});

	it('gives the cloud numbers when both kinds are over', () => {
		expect(availability(90_000, [LOCAL, CLOUD]).blockedReason).toBe(
			'This chat needs about 106k tokens, over the 100k limit for cloud judges. Start a new chat to evaluate again.'
		);
	});
});

describe('when the system prompt alone is too long', () => {
	const ADVICE = 'Shorten the system prompt in a new chat, or raise the limit in Settings.';

	it('warns with advice that a new chat would not give', () => {
		const inputTokens = 26_000 - LOCAL_REPLY;
		expect(availability(inputTokens, [LOCAL], LOCAL.id, 20_800).warning).toBe(
			`This chat is using about 26k of the 32k tokens available for evaluation. ${ADVICE}`
		);
		expect(availability(inputTokens, [LOCAL, CLOUD], LOCAL.id, 20_800).warning).toContain(
			`${ADVICE} You can also choose a cloud judge.`
		);
	});

	it('blocks with the same advice, and still suggests a judge that fits', () => {
		const inputTokens = 35_000 - LOCAL_REPLY;
		expect(availability(inputTokens, [LOCAL], null, 29_000).blockedReason).toBe(
			`This chat needs about 35k tokens, over the 32k limit for local judges. ${ADVICE}`
		);
		expect(availability(inputTokens, [LOCAL, CLOUD], null, 29_000).disabledReasons.local).toContain(
			`${ADVICE} You can also choose a cloud judge.`
		);
	});
});

it('is empty below 80%', () => {
	expect(availability(1_500, [LOCAL, CLOUD], LOCAL.id)).toEqual(NOTHING);
});

it('is empty until models are loaded', () => {
	expect(availability(200_000, [], LOCAL.id)).toEqual(NOTHING);
});

it('knows which judges are over the limit', () => {
	const result = availability(31_000, [LOCAL, CLOUD]);
	expect(isJudgeOverLimit(result, LOCAL.id)).toBe(true);
	expect(isJudgeOverLimit(result, CLOUD.id)).toBe(false);
});

describe('picker notes', () => {
	const CLOUD_NOTICE = 'Cloud judges receive this whole chat, including replies from local models.';

	it('says what cloud judges receive when one is listed', () => {
		expect(getJudgePickerNotes(availability(1_500, [LOCAL, CLOUD]), [LOCAL, CLOUD])).toEqual([
			CLOUD_NOTICE
		]);
		expect(getJudgePickerNotes(availability(1_500, [LOCAL]), [LOCAL])).toEqual([]);
	});

	it('explains disabled judges first', () => {
		const result = availability(31_000, [LOCAL, CLOUD]);
		expect(getJudgePickerNotes(result, [LOCAL, CLOUD])).toEqual([
			result.disabledReasons.local,
			CLOUD_NOTICE
		]);
	});
});
