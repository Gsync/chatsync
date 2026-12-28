import { isPromptTooLongError } from '$lib/server/services/evaluation/promptTooLong';
import type { ModelFailure } from '$lib/server/services/models/resolveModel';
import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';
import type { RunErrorCause } from '$lib/utils/run';

type Clues = { statuses: number[]; codes: string[]; texts: string[] };
type Names = { providerName: string; modelName: string };
export type RunErrorDescription = { cause: RunErrorCause; message: string };

const LOCAL_PROVIDERS: string[] = [PROVIDER_DISPLAY_NAMES.ollama, PROVIDER_DISPLAY_NAMES.lmstudio];

type Rule = {
	cause: RunErrorCause;
	statuses?: number[];
	codes?: string[];
	matches?: (text: string) => boolean;
};

// The first match wins. A silent server also says "fetch failed", so `slow` comes before
// `unreachable`.
const RULES: Rule[] = [
	{ cause: 'slow', codes: ['UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'] },
	{
		cause: 'too_long',
		codes: ['context_length_exceeded'],
		matches: (text) => isPromptTooLongError({ message: text })
	},
	{
		cause: 'refused',
		matches: (text) =>
			/content exists risk|flagged|content[ _]policy|usage policy|requires moderation/i.test(text)
	},
	{
		cause: 'credit',
		statuses: [402],
		codes: ['insufficient_quota'],
		matches: (text) => /insufficient[ _](balance|quota|credits)/i.test(text)
	},
	{
		cause: 'key',
		statuses: [401, 403],
		matches: (text) => /api key not valid|(invalid|incorrect) api key/i.test(text)
	},
	{ cause: 'rate_limit', statuses: [429], codes: ['rate_limit_exceeded'] },
	{
		cause: 'model_missing',
		statuses: [404],
		matches: (text) =>
			/model\b.{0,100}not (found|exist)|does not exist|not a valid model/i.test(text)
	},
	{
		cause: 'unreachable',
		codes: [
			'ECONNREFUSED',
			'ECONNRESET',
			'ENOTFOUND',
			'EAI_AGAIN',
			'ETIMEDOUT',
			'EHOSTUNREACH',
			'UND_ERR_SOCKET',
			'UND_ERR_CONNECT_TIMEOUT'
		],
		matches: (text) => /fetch failed/i.test(text)
	}
];

function isText(value: unknown): value is string {
	return typeof value === 'string' && value !== '';
}

function isNumber(value: unknown): value is number {
	return typeof value === 'number';
}

// Each SDK puts the status, code and message in different places, sometimes on a nested error.
function collectClues(error: unknown): Clues {
	if (isText(error)) return { statuses: [], codes: [], texts: [error] };
	if (!error || typeof error !== 'object') return { statuses: [], codes: [], texts: [] };
	const fields = error as Record<string, unknown>;
	const nested = [collectClues(fields.cause), collectClues(fields.error)];
	return {
		statuses: [
			...[fields.statusCode, fields.status_code, fields.code].filter(isNumber),
			...nested.flatMap(({ statuses }) => statuses)
		],
		codes: [...[fields.code, fields.type].filter(isText), ...nested.flatMap(({ codes }) => codes)],
		texts: [
			...[fields.message, fields.responseBody].filter(isText),
			...nested.flatMap(({ texts }) => texts)
		]
	};
}

export function findCause(error: unknown): RunErrorCause {
	const clues = collectClues(error);
	const rule = RULES.find(
		({ statuses = [], codes = [], matches = () => false }) =>
			clues.statuses.some((status) => statuses.includes(status)) ||
			clues.codes.some((code) => codes.includes(code)) ||
			clues.texts.some(matches)
	);
	return rule?.cause ?? 'other';
}

function describeUnreachable(providerName: string): string {
	const check = LOCAL_PROVIDERS.includes(providerName)
		? 'Check that it is running'
		: 'Check your connection';
	return `${providerName} can't be reached. ${check}, then start a new run.`;
}

function describeModelMissing({ providerName, modelName }: Names): string {
	return `${modelName} isn't available from ${providerName}. Choose another model.`;
}

function describeOther(error: unknown, providerName: string, temperature: number | null): string {
	const [words] = collectClues(error).texts;
	const message = `${providerName} returned an error${words ? `: ${words}` : ''}`;
	if (temperature === null) return message;
	const sentence = /[.!?]$/.test(message) ? message : `${message}.`;
	return `${sentence} This model may not accept this temperature. Start a new run to change it.`;
}

export function describeRunError(
	error: unknown,
	{ providerName, modelName, temperature }: Names & { temperature: number | null }
): RunErrorDescription {
	const cause = findCause(error);
	const messages: Partial<Record<RunErrorCause, string>> = {
		too_long: `The text is too long for ${modelName}. Try a model with a larger context.`,
		refused: `${providerName} refused this content.`,
		key: `${providerName} rejected the API key. Check it in Settings, then start a new run.`,
		credit: `Your ${providerName} account has no credit left. Add some, then start a new run.`,
		rate_limit: `${providerName}'s rate limit was reached. Wait a while, then start a new run.`,
		unreachable: describeUnreachable(providerName),
		model_missing: describeModelMissing({ providerName, modelName }),
		slow: `The request took too long. ${providerName} sent nothing for 5 minutes.`
	};
	return { cause, message: messages[cause] ?? describeOther(error, providerName, temperature) };
}

export function describeModelFailure({ reason }: ModelFailure, names: Names): RunErrorDescription {
	const { providerName } = names;
	if (reason === 'missing_key') {
		const message = `${providerName} has no API key. Add one in Settings, then start a new run.`;
		return { cause: 'key', message };
	}
	if (reason === 'unreachable') {
		return { cause: 'unreachable', message: describeUnreachable(providerName) };
	}
	return { cause: 'model_missing', message: describeModelMissing(names) };
}
