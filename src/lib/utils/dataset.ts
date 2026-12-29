import type { DatasetSummary, TestCaseSummary } from '$lib/types/database';
import { cleanText, isTextTooLong, TEXT_TOO_LONG } from './chatSettings';
import { parseName, type NameResult } from './project';
import { parseInputs, type InputsResult, type TestCaseInputs } from './testCaseInputs';
import { sortNames } from './variables';

export const DATASET_NAME_TAKEN = 'This project already has a dataset with this name.';
export const TEST_CASE_NAME_TAKEN = 'This dataset already has a test case with this name.';
export const DATASET_MISSING = 'This dataset no longer exists.';
export const TEST_CASE_MISSING = 'This test case no longer exists.';
export const TEST_CASE_CHANGED =
	'This test case was changed since you opened it, so nothing was saved.';

export type TestCaseDetails = { name: string; note: string };
export type NewTestCase = TestCaseDetails & { inputs: TestCaseInputs };
// The version that the user saw. Without inputs, they stay as they are.
export type TestCaseEdit = TestCaseDetails & { updatedAt: string; inputs?: TestCaseInputs };
export type TestCaseField = 'name' | 'note' | 'dataset' | 'message' | 'values';
export type TestCaseErrors = Partial<Record<TestCaseField, string>>;
export type DatasetChoice = { id: string } | { name: string };
export type TestCaseRequest = TestCaseDetails & {
	messageId: string;
	modelId: string;
	dataset: DatasetChoice;
};

// Fixed when the dialog opens, because the chat can change behind it.
export type TestCaseSource = {
	messageId: string;
	modelId: string;
	modelName: string;
	variableNames: string[];
};

type Input<T> = Partial<Record<keyof T, unknown>>;
export type TestCaseDetailsResult =
	| { ok: true; values: TestCaseDetails }
	| { ok: false; errors: TestCaseErrors };
export type TestCaseRequestResult =
	| { ok: true; request: TestCaseRequest }
	| { ok: false; errors: TestCaseErrors };
export type NewTestCaseResult =
	| { ok: true; values: NewTestCase }
	| { ok: false; errors: TestCaseErrors };
export type TestCaseEditResult =
	| { ok: true; edit: TestCaseEdit }
	| { ok: false; errors: TestCaseErrors };
type DatasetChoiceResult = { ok: true; choice: DatasetChoice } | { ok: false; message: string };

export function parseDatasetName(value: unknown): NameResult {
	return parseName(value, 'Enter a dataset name.');
}

export function parseTestCaseDetails(input: Input<TestCaseDetails>): TestCaseDetailsResult {
	const parsedName = parseName(input.name, 'Enter a test case name.');
	const note = typeof input.note === 'string' ? cleanText(input.note) : '';
	const noteError = isTextTooLong(note) ? TEXT_TOO_LONG : null;

	if (parsedName.ok && !noteError) return { ok: true, values: { name: parsedName.name, note } };
	const errors: TestCaseErrors = {};
	if (!parsedName.ok) errors.name = parsedName.message;
	if (noteError) errors.note = noteError;
	return { ok: false, errors };
}

function parseDatasetChoice(value: unknown): DatasetChoiceResult {
	const { id, name } = (value ?? {}) as { id?: unknown; name?: unknown };
	if (typeof id === 'string') return { ok: true, choice: { id } };
	if (name === undefined) return { ok: false, message: 'Choose a dataset.' };

	const parsed = parseDatasetName(name);
	return parsed.ok ? { ok: true, choice: { name: parsed.name } } : parsed;
}

function toText(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

export function parseTestCaseRequest(input: Input<TestCaseRequest>): TestCaseRequestResult {
	const details = parseTestCaseDetails(input);
	const dataset = parseDatasetChoice(input.dataset);

	if (details.ok && dataset.ok) {
		const request = {
			...details.values,
			messageId: toText(input.messageId),
			modelId: toText(input.modelId),
			dataset: dataset.choice
		};
		return { ok: true, request };
	}
	const errors: TestCaseErrors = details.ok ? {} : { ...details.errors };
	if (!dataset.ok) errors.dataset = dataset.message;
	return { ok: false, errors };
}

function parseInputFields(value: unknown): InputsResult {
	return parseInputs((value ?? {}) as Record<string, unknown>);
}

function collectErrors(
	details: TestCaseDetailsResult,
	inputs: InputsResult | undefined
): TestCaseErrors {
	const errors: TestCaseErrors = details.ok ? {} : { ...details.errors };
	if (inputs && !inputs.ok) errors[inputs.field] = inputs.message;
	return errors;
}

export function parseNewTestCase(input: Input<NewTestCase>): NewTestCaseResult {
	const details = parseTestCaseDetails(input);
	const inputs = parseInputFields(input.inputs);
	if (details.ok && inputs.ok) {
		return { ok: true, values: { ...details.values, inputs: inputs.inputs } };
	}
	return { ok: false, errors: collectErrors(details, inputs) };
}

export function parseTestCaseEdit(input: Input<TestCaseEdit>): TestCaseEditResult {
	const details = parseTestCaseDetails(input);
	const inputs = input.inputs === undefined ? undefined : parseInputFields(input.inputs);
	if (details.ok && (!inputs || inputs.ok)) {
		const edit = { ...details.values, updatedAt: toText(input.updatedAt) };
		return { ok: true, edit: inputs ? { ...edit, inputs: inputs.inputs } : edit };
	}
	return { ok: false, errors: collectErrors(details, inputs) };
}

export const INPUT_FIELDS = ['plainText', 'template', 'variableValues'];

export function findUnknownField(body: unknown, allowed: string[]): string | null {
	return Object.keys(body ?? {}).find((key) => !allowed.includes(key)) ?? null;
}

const FIELDS: TestCaseField[] = ['name', 'note', 'dataset', 'message', 'values'];

export function getErrorField(details: unknown): TestCaseField | null {
	const { field } = (details ?? {}) as { field?: unknown };
	return FIELDS.find((known) => known === field) ?? null;
}

// Another tab saved the test case after this one loaded it.
export function isOutOfDate(details: unknown): boolean {
	return ((details ?? {}) as { reason?: unknown }).reason === 'changed';
}

// The list is newest first, so the first set to reach the highest count wins a tie.
export function getVariablesHint(testCases: TestCaseSummary[], names: string[]): string | null {
	const keyOf = (list: string[]) => sortNames(list).join(', ');
	const counts = new Map<string, number>();
	for (const { variableNames } of testCases) {
		const key = keyOf(variableNames);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	if (counts.has(keyOf(names))) return null;
	// Test cases without variables have no names to show.
	const named = [...counts].filter(([key]) => key !== '');
	if (named.length === 0) return null;
	const [common] = named.reduce((best, entry) => (entry[1] > best[1] ? entry : best));
	return `${counts.size > 1 ? 'Some' : 'Other'} test cases in this dataset use ${common}.`;
}

export function countTestCases(count: number): string {
	return `${count} test case${count === 1 ? '' : 's'}`;
}

export const RUNS_KEEP_COPIES = 'Past runs keep their own copies.';

export function getDatasetDeleteMessage(dataset: DatasetSummary): string {
	const { name, testCaseCount } = dataset;
	const cases = testCaseCount > 0 ? ` and its ${countTestCases(testCaseCount)}` : '';
	return `"${name}"${cases} will be permanently deleted. ${RUNS_KEEP_COPIES}`;
}
