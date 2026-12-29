import { saveTestCaseValues } from '$lib/state/datasets.svelte';
import type { Prompt } from '$lib/types/database';
import type { ApiClientError } from '$lib/utils/apiClient';
import { cleanText, type ChatSettings } from '$lib/utils/chatSettings';
import {
	canClear,
	clearingLosesText,
	clearSetup,
	composeMessage,
	continueSetup,
	copyValue,
	describeSetup,
	findInvalidField,
	forgetPrompt,
	getChangedValues,
	getFieldNames,
	getUnusedNames,
	isEdited,
	isMarkedMissing,
	losesSystemPrompt,
	markMissing,
	NEW_SETUP,
	openChatSetup,
	openingLosesText,
	openScenarioSetup,
	pickingLosesText,
	pickPrompt,
	repeatingLosesText,
	repeatSetup,
	setValue,
	startSetup,
	takeSavedPrompt,
	takeSavedValues,
	takeSentMessage,
	withMessage,
	type ChatSetup,
	type OutgoingMessage,
	type RepeatedMessage,
	type SetupField
} from '$lib/utils/chatSetup';
import { toVersion } from '$lib/utils/runSetup';
import type { OpenedScenario, Scenario, ScenarioSource } from '$lib/utils/scenario';
import { getValue } from '$lib/utils/variables';
import { MediaQuery } from 'svelte/reactivity';

export type Question = {
	title: string;
	confirmLabel: string;
	onConfirm: () => void;
	focusOnConfirm?: HTMLElement;
	focusOnCancel?: HTMLElement;
};

let setup = $state.raw<ChatSetup>(NEW_SETUP);
// Goes up when text is filled in for the user, so the fields can scroll back to the first line.
let fillCount = $state(0);
let panelOpen = $state(false);
let question = $state.raw<Question | null>(null);
// The settings panel sits beside the message box from this width, and covers it below. In rem, to
// match the classes in SidePanel.svelte.
const isWide = new MediaQuery('min-width: 68.75rem');

function fill(next: ChatSetup): void {
	setup = next;
	fillCount += 1;
}

export function getFillCount(): number {
	return fillCount;
}

export function getSystemPrompt(): string {
	return setup.systemPrompt;
}

export function setSystemPrompt(systemPrompt: string): void {
	setup = { ...setup, systemPrompt };
}

export function getTemperature(): number | null {
	return setup.temperature;
}

export function setTemperature(temperature: number | null): void {
	setup = { ...setup, temperature };
}

export function isTemperatureUnreadable(): boolean {
	return setup.isTemperatureUnreadable;
}

export function setTemperatureUnreadable(isTemperatureUnreadable: boolean): void {
	setup = { ...setup, isTemperatureUnreadable };
}

export function getInputValue(): string {
	return setup.message;
}

export function setInputValue(message: string): void {
	setup = withMessage(setup, message);
}

export function getVariableNames(): string[] {
	return getFieldNames(setup);
}

export function getVariableValue(name: string): string {
	return getValue(setup.values, name);
}

export function setVariableValue(name: string, value: string): void {
	setup = setValue(setup, name, value);
}

export function getUnusedValueNames(): string[] {
	return getUnusedNames(setup);
}

export function reuseValue(from: string, to: string): void {
	setup = copyValue(setup, { from, to });
}

export function getChangedValueNames(): string[] {
	return Object.keys(getChangedValues(setup));
}

// Only these values. The message and its mode change only in the test case's edit form.
export async function saveChangedValues(): Promise<ApiClientError | null> {
	const testCase = setup.source?.testCase;
	if (!testCase) return null;
	const changed = getChangedValues(setup);
	const result = await saveTestCaseValues(testCase, {
		updatedAt: testCase.updatedAt,
		values: changed
	});
	if (!result.ok) return result.error;
	const texts = Object.entries(changed).map(([name, { text }]) => [name, text]);
	setup = takeSavedValues(setup, {
		...testCase,
		updatedAt: toVersion(result.data).updatedAt,
		values: { ...testCase.values, ...Object.fromEntries(texts) }
	});
	return null;
}

export function isValueMissing(name: string): boolean {
	return isMarkedMissing(setup, name);
}

// Returns the first variable without a value.
export function markMissingValues(): string | null {
	setup = markMissing(setup);
	return setup.missing[0] ?? null;
}

export function isPlainText(): boolean {
	return setup.isPlainText;
}

export function setPlainText(isPlainText: boolean): void {
	setup = { ...setup, isPlainText, missing: [] };
}

export function getOutgoingMessage(): OutgoingMessage {
	return composeMessage(setup);
}

export function clearSentMessage(): void {
	setup = takeSentMessage(setup);
}

export function getSelectedPrompt(): Prompt | null {
	return setup.selected;
}

export function isPromptEdited(): boolean {
	return isEdited(setup);
}

// beforePick runs only once the user has agreed to lose any text.
export function choosePrompt(
	prompt: Prompt | null,
	{ focusAfter, beforePick }: { focusAfter?: HTMLElement; beforePick?: () => void } = {}
): void {
	const pick = () => {
		beforePick?.();
		fill(pickPrompt(setup, prompt));
		// Below this width it would cover the message box. A panel that is already open stays open.
		if (isWide.current) openPanel();
	};
	if (!pickingLosesText(setup, prompt)) return pick();
	ask({
		title: 'Replace your current text?',
		confirmLabel: 'Replace',
		onConfirm: pick,
		focusOnConfirm: focusAfter,
		focusOnCancel: focusAfter
	});
}

export function applySavedPrompt(
	prompt: Prompt,
	options: { hasStarted: boolean; keepsEdits: boolean }
): void {
	fill(takeSavedPrompt(setup, prompt, options));
}

export function forgetSelectedPrompt(id: string): void {
	setup = forgetPrompt(setup, id);
}

export function startNewSetup(): void {
	fill(startSetup(setup));
}

export function continueInNewChat(): void {
	const next = continueSetup(setup);
	if (next !== setup) fill(next);
}

export function repeatMessage(
	repeated: RepeatedMessage,
	{ keepsPanel }: { keepsPanel: boolean }
): void {
	if (!keepsPanel) panelOpen = false;
	// The panel's "New chat" takes the latest saved system prompt. "Try other values" keeps the chat's own.
	fill(repeatSetup(keepsPanel ? continueSetup(setup) : setup, repeated));
}

export function getSource(): ScenarioSource | null {
	return setup.source;
}

export function wouldOpeningLoseText(scenario: Scenario): boolean {
	return openingLosesText(setup, scenario);
}

export function fillScenario(opened: OpenedScenario): void {
	fill(openScenarioSetup(opened));
	panelOpen = isWide.current;
}

export function markModelChosen(): void {
	if (!setup.source) return;
	setup = { ...setup, source: { ...setup.source, hasChosenModel: true } };
}

export function getChatSettings(): ChatSettings {
	return { systemPrompt: cleanText(setup.systemPrompt), temperature: setup.temperature };
}

export function getInvalidField(): SetupField | null {
	return findInvalidField(setup);
}

export function getSetupLabel(): string {
	return describeSetup(setup);
}

export function canClearSetup(): boolean {
	return canClear(setup);
}

export function clearSetupTexts(messageBox: HTMLElement | undefined): void {
	const clear = () => fill(clearSetup(setup));
	if (clearingLosesText(setup)) {
		ask({
			title: 'Clear your current text?',
			confirmLabel: 'Clear',
			onConfirm: clear,
			focusOnConfirm: messageBox
		});
		return;
	}
	clear();
	messageBox?.focus();
}

export function isPanelOpen(): boolean {
	return panelOpen;
}

export function isPanelCovering(): boolean {
	return panelOpen && !isWide.current;
}

export function openPanel(): void {
	panelOpen = true;
}

export function closePanel(): void {
	panelOpen = false;
}

export function togglePanel(): void {
	panelOpen = !panelOpen;
}

export function resetSetup(): void {
	question = null;
	panelOpen = false;
	fill(NEW_SETUP);
}

export function markSystemPromptSaved(savedSystemPrompt: string): void {
	// A chat can finish saving after another one was opened, whose text is then the saved one.
	if (cleanText(setup.systemPrompt) !== savedSystemPrompt) return;
	setup = { ...setup, savedSystemPrompt };
}

export function showChatSetup(settings: ChatSettings): void {
	panelOpen = false;
	fill(openChatSetup(setup, settings));
}

export function wouldLoseSystemPrompt(next: string): boolean {
	return losesSystemPrompt(setup, next);
}

export function wouldRepeatingLoseText(repeated: RepeatedMessage): boolean {
	return repeatingLosesText(setup, repeated);
}

export function getQuestion(): Question | null {
	return question;
}

export function ask(next: Question): void {
	question = next;
}

export function answerQuestion(isConfirmed: boolean): void {
	const answered = question;
	question = null;
	if (isConfirmed) answered?.onConfirm();
}
