export type VariableValues = Record<string, string>;
export type FilledTemplate = { template: string; values: VariableValues };
export type TemplatePart = { text: string; isVariable: boolean };

export const SYSTEM_PROMPT_NOTE =
	'Variables work only in the user message. This text will be sent as typed.';

// \p{M} covers accents stored as separate characters, as in text copied from some PDFs.
const VARIABLE = /\{\{[ \t]*(\p{L}[\p{L}\p{M}\p{Nd}_]*)[ \t]*\}\}/gu;

export function variableFieldId(name: string): string {
	return `variable-${name}`;
}

export function findVariables(template: string): string[] {
	return [...new Set([...template.matchAll(VARIABLE)].map(([, name]) => name))];
}

// Text that looks like a variable but is sent as typed, such as "{{resume text}}".
export function findInvalidVariables(template: string): string[] {
	const inBraces = template.match(/\{\{[^{}\n]+\}\}/g) ?? [];
	return [...new Set(inBraces)].filter((text) => findVariables(text).length === 0);
}

export function sortNames(names: string[]): string[] {
	return [...names].sort((a, b) => a.localeCompare(b));
}

// A variable can be called "constructor", which every object already has.
export function getValue(values: VariableValues, name: string): string {
	return Object.hasOwn(values, name) ? values[name] : '';
}

export function fillVariables({ template, values }: FilledTemplate): string {
	return template.replace(VARIABLE, (_, name: string) => getValue(values, name));
}

function getFilledLength({ template, values }: FilledTemplate): number {
	return [...template.matchAll(VARIABLE)].reduce(
		(length, [match, name]) => length - match.length + getValue(values, name).length,
		template.length
	);
}

export function findMissingValues({ template, values }: FilledTemplate): string[] {
	return findVariables(template).filter((name) => !getValue(values, name).trim());
}

export function keepUsedValues({ template, values }: FilledTemplate): FilledTemplate {
	const used = findVariables(template).map((name) => [name, getValue(values, name)]);
	return { template, values: Object.fromEntries(used) };
}

export function describeValues({ template, values }: FilledTemplate): string {
	const texts = findVariables(template).map((name) => getValue(values, name));
	return texts.join(' · ').replace(/\s+/g, ' ').trim();
}

export function splitAtVariables(template: string): TemplatePart[] {
	const parts: TemplatePart[] = [];
	let end = 0;
	for (const match of template.matchAll(VARIABLE)) {
		parts.push({ text: template.slice(end, match.index), isVariable: false });
		parts.push({ text: match[0], isVariable: true });
		end = match.index + match[0].length;
	}
	return [...parts, { text: template.slice(end), isVariable: false }];
}

// Repeating a variable can turn a small request into gigabytes. The models were sent the same text,
// so a real message is far below this.
export const MAX_FILLED_LENGTH = 5_000_000;

export function isFilledTooLong(filled: FilledTemplate): boolean {
	return getFilledLength(filled) > MAX_FILLED_LENGTH;
}

export type UserMessageResult =
	| { ok: true; content: string; filled?: FilledTemplate }
	| { ok: false; message: string };

function hasOnlyTextValues(template: string, values: object): values is VariableValues {
	const given = new Map<string, unknown>(Object.entries(values));
	return findVariables(template).every(
		(name) => !given.has(name) || typeof given.get(name) === 'string'
	);
}

// A message is either plain text or a template with its values, which is filled in here.
export function parseUserMessage(body: {
	content?: unknown;
	template?: unknown;
	values?: unknown;
}): UserMessageResult {
	const { content, template, values } = body;
	if (template === undefined && values === undefined) {
		if (content && typeof content === 'string') return { ok: true, content };
		return { ok: false, message: 'Missing or invalid content' };
	}
	if (content !== undefined) {
		return { ok: false, message: 'Send either content or a template with values' };
	}
	const isObject = !!values && typeof values === 'object' && !Array.isArray(values);
	if (typeof template !== 'string' || !isObject) {
		return { ok: false, message: 'Missing or invalid template or values' };
	}
	if (findVariables(template).length === 0) {
		return { ok: false, message: 'The template has no variables' };
	}
	if (!hasOnlyTextValues(template, values)) return { ok: false, message: 'Values must be text' };

	const missing = findMissingValues({ template, values });
	if (missing.length > 0) return { ok: false, message: `Missing value for ${missing[0]}` };

	const filled = keepUsedValues({ template, values });
	if (isFilledTooLong(filled)) return { ok: false, message: 'The message is too long' };
	return { ok: true, content: fillVariables(filled), filled };
}
