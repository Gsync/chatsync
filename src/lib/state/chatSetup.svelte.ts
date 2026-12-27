import { cleanText, type ChatSettings } from '$lib/utils/chatSettings';
import {
	findInvalidField,
	losesSystemPrompt,
	NEW_SETUP,
	openChatSetup,
	type ChatSetup,
	type SetupField
} from '$lib/utils/chatSetup';

export type Question = {
	title: string;
	confirmLabel: string;
	onConfirm: () => void;
};

let setup = $state.raw<ChatSetup>(NEW_SETUP);
// Goes up when text is filled in for the user, so the fields can scroll back to the first line.
let fillCount = $state(0);
let question = $state.raw<Question | null>(null);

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

export function getInputValue(): string {
	return setup.message;
}

export function setInputValue(message: string): void {
	setup = { ...setup, message };
}

export function getChatSettings(): ChatSettings {
	return { systemPrompt: cleanText(setup.systemPrompt) };
}

export function getInvalidField(): SetupField | null {
	return findInvalidField(setup);
}

export function resetSetup(): void {
	question = null;
	fill(NEW_SETUP);
}

export function markSystemPromptSaved(savedSystemPrompt: string): void {
	// A chat can finish saving after another one was opened, whose text is then the saved one.
	if (cleanText(setup.systemPrompt) !== savedSystemPrompt) return;
	setup = { ...setup, savedSystemPrompt };
}

export function showChatSetup(systemPrompt: string): void {
	fill(openChatSetup(setup, systemPrompt));
}

export function wouldLoseSystemPrompt(next: string): boolean {
	return losesSystemPrompt(setup, next);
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
