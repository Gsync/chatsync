import type { TestCaseSummary } from '$lib/types/database';
import { isTemperatureValid, TEMPERATURE_INVALID } from './chatSettings';
import {
	mergeValues,
	parseAdditions,
	type Additions,
	type TestCaseInputs,
	type ValuesResult
} from './testCaseInputs';
import { findMissingValues, findVariables, parseUserMessage } from './variables';

export type RunStatus = 'running' | 'completed' | 'stopped' | 'failed' | 'interrupted';
export type ResultStatus = 'waiting' | 'running' | 'done' | 'error' | 'not_run';
export type RunErrorCause =
	| 'too_long'
	| 'refused'
	| 'key'
	| 'credit'
	| 'rate_limit'
	| 'unreachable'
	| 'model_missing'
	| 'slow'
	| 'not_saved'
	| 'other';
export type ReplyMark = 'cut' | 'blocked' | 'empty';

export const RUN_MISSING = "This run doesn't exist.";
export const MESSAGE_NEEDED = 'Add a message or choose a prompt with variables.';
const MAX_ADDED_LENGTH = 200_000;
export const ADDED_TEXT_TOO_LONG =
	'Use 200,000 characters or fewer for all values typed for this run.';
export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
	running: 'Running',
	completed: 'Completed',
	stopped: 'Stopped',
	failed: 'Failed',
	interrupted: 'Interrupted'
};
export const RESULT_STATUS_LABELS: Record<ResultStatus, string> = {
	waiting: 'Waiting',
	running: 'Running',
	done: 'Done',
	error: 'Error',
	not_run: 'Not run'
};
export const MARK_LABELS: Record<ReplyMark, string> = {
	cut: 'Reply was cut off',
	blocked: 'Blocked by the provider',
	empty: 'The model returned no text'
};
// For the table. The full text is saved with the result.
export const CAUSE_LABELS: Record<RunErrorCause, string> = {
	too_long: 'Too long for this model',
	refused: 'Refused by the provider',
	key: 'API key missing or rejected',
	credit: 'No credit left',
	rate_limit: 'Rate limit reached',
	unreachable: "Provider can't be reached",
	model_missing: "Model doesn't exist",
	slow: 'Took too long',
	not_saved: "Couldn't be saved",
	other: 'Request failed'
};

type PromptTexts = { systemPrompt: string; userMessage: string };
// What a list knows about a test case. Its texts aren't loaded.
type FitDetails = Pick<TestCaseSummary, 'variableNames' | 'messageKind' | 'templateNames'>;
export type BuiltRequest =
	// Without a template, the message is sent as typed.
	| { ok: true; systemPrompt: string; template: string | null; userMessage: string }
	| { ok: false; message: string };

// Every other cause would probably affect the next requests too.
export function continuesAfter(cause: RunErrorCause): boolean {
	return cause === 'too_long' || cause === 'refused';
}

// The only place that decides this. When test cases can hold earlier turns, those count too.
export function usesTestCase({ userMessage }: PromptTexts): boolean {
	return userMessage === '' || findVariables(userMessage).length > 0;
}

// If the prompt has its own message, the test case's message isn't used, so its variables don't count.
export function findNeededNames({ userMessage }: PromptTexts, testCase: FitDetails): string[] {
	return userMessage ? findVariables(userMessage) : testCase.templateNames;
}

export function findMissingNames(prompt: PromptTexts, testCase: FitDetails): string[] {
	const { variableNames } = testCase;
	return findNeededNames(prompt, testCase).filter((name) => !variableNames.includes(name));
}

export function needsMessage({ userMessage }: PromptTexts, { messageKind }: FitDetails): boolean {
	return userMessage === '' && messageKind === 'none';
}

// Names are enough, because a test case is never saved with a blank value.
export function fitsPrompt(prompt: PromptTexts, testCase: FitDetails): boolean {
	if (!usesTestCase(prompt) || needsMessage(prompt, testCase)) return false;
	return findMissingNames(prompt, testCase).length === 0;
}

// Adds only what the chosen message lacks, so a saved value is never replaced for one run.
export function resolveAdditions(
	prompt: PromptTexts,
	testCase: TestCaseInputs,
	additions: Additions
): ValuesResult {
	const template = prompt.userMessage || testCase.template || '';
	const missing = new Set(findMissingValues({ template, values: testCase.variableValues }));
	const unneeded = Object.keys(additions).find((name) => !missing.has(name));
	if (unneeded) return { ok: false, message: `The value added for ${unneeded} isn't needed` };
	return mergeValues(testCase.variableValues, additions);
}

// Used by the preview and by the server, so both have the same text. The template is trimmed as in
// composeMessage(), so the Playground sends the same text too.
export function buildRequest(prompt: PromptTexts, testCase: TestCaseInputs): BuiltRequest {
	const { systemPrompt } = prompt;
	const template = (prompt.userMessage || testCase.template)?.trim();
	if (!template) {
		const { plainText } = testCase;
		if (!plainText) return { ok: false, message: MESSAGE_NEEDED };
		return { ok: true, systemPrompt, template: null, userMessage: plainText };
	}
	const message = parseUserMessage({ template, values: testCase.variableValues });
	if (!message.ok) return message;
	return { ok: true, systemPrompt, template, userMessage: message.content };
}

const MAX_NAMED = 5;

export function describeProblems(problems: { name: string; message: string }[]): string {
	const named = problems
		.slice(0, MAX_NAMED)
		.map(({ name, message }) => `"${name}": ${message.replace(/\.$/, '')}.`);
	const rest = problems.length - named.length;
	const others = rest === 1 ? '1 more test case' : `${rest} more test cases`;
	const unnamed = rest > 0 ? [`${others} can't be run.`] : [];
	return ['Nothing was sent.', ...named, ...unnamed].join(' ');
}

export function getReplyMark(reply: {
	finishReason: string | null;
	isEmpty: boolean;
}): ReplyMark | null {
	if (reply.finishReason === 'content-filter') return 'blocked';
	if (reply.finishReason === 'length') return 'cut';
	return reply.isEmpty ? 'empty' : null;
}

export type VersionedId = { id: string; updatedAt: string };
export type SentTestCase = VersionedId & { additions?: Additions };
export type RunRequest = {
	datasetId: string;
	prompt: VersionedId;
	modelId: string;
	modelName: string;
	temperature: number | null;
	testCases: SentTestCase[];
};
export type RunRequestResult = { ok: true; request: RunRequest } | { ok: false; message: string };
export type RunChanges = {
	prompt: 'changed' | 'deleted' | null;
	changedIds: string[];
	deletedIds: string[];
};

function parseVersionedId(value: unknown): VersionedId | null {
	const { id, updatedAt } = (value ?? {}) as Record<string, unknown>;
	if (typeof id !== 'string' || typeof updatedAt !== 'string') return null;
	return Number.isNaN(Date.parse(updatedAt)) ? null : { id, updatedAt };
}

function parseSentTestCase(value: unknown): SentTestCase | null {
	const version = parseVersionedId(value);
	if (!version) return null;
	const { additions: input } = value as { additions?: unknown };
	if (input === undefined) return version;
	const additions = parseAdditions(input);
	return additions && { ...version, additions };
}

// Matches don't count, because only their names are sent.
export function isAddedTextTooLong(testCases: SentTestCase[]): boolean {
	const texts = testCases
		.flatMap(({ additions = {} }) => Object.values(additions))
		.map((addition) => ('text' in addition ? addition.text.length : 0));
	return texts.reduce((total, length) => total + length, 0) > MAX_ADDED_LENGTH;
}

export function parseRunRequest(input: Record<string, unknown>): RunRequestResult {
	const { datasetId, modelId, modelName, temperature = null } = input;
	const prompt = parseVersionedId(input.prompt);
	const testCases = Array.isArray(input.testCases) ? input.testCases.map(parseSentTestCase) : [];
	const known = testCases.filter((testCase) => testCase !== null);

	if (typeof datasetId !== 'string' || !prompt) return { ok: false, message: 'Choose a prompt.' };
	if (!modelId || typeof modelId !== 'string' || !modelName || typeof modelName !== 'string') {
		return { ok: false, message: 'Choose a model.' };
	}
	if (
		temperature !== null &&
		(typeof temperature !== 'number' || !isTemperatureValid(temperature))
	) {
		return { ok: false, message: TEMPERATURE_INVALID };
	}
	const uniqueCount = new Set(known.map(({ id }) => id)).size;
	if (uniqueCount === 0 || uniqueCount !== testCases.length) {
		return { ok: false, message: 'Choose at least one test case.' };
	}
	if (isAddedTextTooLong(known)) return { ok: false, message: ADDED_TEXT_TOO_LONG };
	const request = { datasetId, prompt, modelId, modelName, temperature, testCases: known };
	return { ok: true, request };
}

type Current = { id: string; updatedAt: Date };

function isSameVersion(sent: VersionedId, current: Current): boolean {
	return Date.parse(sent.updatedAt) === current.updatedAt.getTime();
}

export function findChanges(
	request: Pick<RunRequest, 'prompt' | 'testCases'>,
	current: { prompt: Current | undefined; testCases: Current[] }
): RunChanges | null {
	const byId = new Map(current.testCases.map((testCase) => [testCase.id, testCase]));
	const deletedIds = request.testCases.filter(({ id }) => !byId.has(id)).map(({ id }) => id);
	const changedIds = request.testCases
		.filter((sent) => byId.has(sent.id) && !isSameVersion(sent, byId.get(sent.id)!))
		.map(({ id }) => id);
	const isPromptSame = current.prompt && isSameVersion(request.prompt, current.prompt);
	const prompt = !current.prompt ? 'deleted' : isPromptSame ? null : 'changed';
	const isSame = !prompt && deletedIds.length === 0 && changedIds.length === 0;
	return isSame ? null : { prompt, changedIds, deletedIds };
}

export type RunEndNote = { tone: 'danger' | 'warning' | 'neutral'; text: string };

function countNotRun(count: number): string {
	if (count === 0) return '';
	return count === 1 ? " 1 test case wasn't run." : ` ${count} test cases weren't run.`;
}

export function describeRunEnd(run: {
	status: RunStatus;
	errorMessage: string | null;
	notRun: number;
}): RunEndNote | null {
	const left = countNotRun(run.notRun);
	if (run.status === 'stopped') return { tone: 'neutral', text: `You stopped this run.${left}` };
	if (run.status === 'interrupted') {
		return { tone: 'warning', text: `The server restarted during this run.${left}` };
	}
	if (run.status === 'failed') return { tone: 'danger', text: `${run.errorMessage}${left}` };
	return null;
}

export function countErrors(count: number): string {
	return `${count} error${count === 1 ? '' : 's'}`;
}

// A failed or interrupted run has a banner that screen readers announce by itself.
export function describeRunAnnouncement(run: {
	status: RunStatus;
	total: number;
	finished: number;
	errors: number;
}): string {
	if (run.status === 'stopped') {
		const notRun = run.total - run.finished;
		return describeRunEnd({ status: run.status, errorMessage: null, notRun })!.text;
	}
	if (run.status !== 'completed') return '';
	const errors = run.errors > 0 ? `, ${countErrors(run.errors)}` : '';
	return `Run completed. ${run.finished} of ${run.total} test cases tried${errors}.`;
}

export function formatDuration(ms: number): string {
	return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(2)}s`;
}

const DAY_IN_MS = 1000 * 60 * 60 * 24;

function startOfDay(date: Date): number {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function describeDay(date: Date, now: Date): string {
	// Rounded, because a day is 23 or 25 hours long when the clocks change.
	const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_IN_MS);
	if (days <= 0) return 'Today';
	if (days === 1) return 'Yesterday';
	return days < 7 ? `${days} days ago` : date.toLocaleDateString();
}

// formatDay() counts 24 hours, which would put last night's time under "Today".
export function formatStart(date: Date | string, now = new Date()): string {
	const start = new Date(date);
	const time = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	return `${describeDay(start, now)}, ${time}`;
}

export function countResults({ finished, total }: { finished: number; total: number }): string {
	return finished === total ? `${total}` : `${finished} of ${total}`;
}

export function getRunDeleteMessage(run: {
	promptName: string;
	datasetName: string;
	startedAt: Date | string;
}): string {
	const { promptName, datasetName, startedAt } = run;
	return `The run of "${promptName}" on "${datasetName}" (${formatStart(startedAt)}) will be permanently deleted, with its copies of prompts, values and replies.`;
}
