<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import { savePrompt } from '$lib/state/prompts.svelte';
	import type { Prompt } from '$lib/types/database';
	import { formatErrorForUi, type ApiClientError } from '$lib/utils/apiClient';
	import { parsePrompt, type PromptDraft, type PromptErrors } from '$lib/utils/prompt';
	import { findVariables, SYSTEM_PROMPT_NOTE } from '$lib/utils/variables';
	import VariableHint from './VariableHint.svelte';

	interface Props {
		draft: PromptDraft;
		onSaved: (prompt: Prompt) => void;
		onMissing: (prompt: Prompt) => void;
		onCancel: () => void;
	}

	let { draft, onSaved, onMissing, onCancel }: Props = $props();

	// The dialog removes this form when it closes, so each opening starts from its draft.
	// svelte-ignore state_referenced_locally
	const initial = draft.values;
	// svelte-ignore state_referenced_locally
	let target = $state.raw(draft.target);
	let name = $state(initial.name);
	let systemPrompt = $state(initial.systemPrompt);
	let userMessage = $state(initial.userMessage);
	let hasSystemVariables = $derived(findVariables(systemPrompt).length > 0);
	let errors = $state.raw<PromptErrors>({ name: null, text: null });
	let failure = $state<string | null>(null);
	let saving = $state(false);

	export function hasUnsavedChanges(): boolean {
		return (
			name !== initial.name ||
			systemPrompt !== initial.systemPrompt ||
			userMessage !== initial.userMessage
		);
	}

	export function isSaving(): boolean {
		return saving;
	}

	// Waits a frame, because the control that opened the dialog can take focus back.
	function focusOnOpen(input: HTMLInputElement) {
		requestAnimationFrame(() => input.focus());
	}

	function showFailure(error: ApiClientError) {
		if (error.status === 409) {
			errors = { name: error.message, text: null };
			return;
		}
		if (error.status === 404 && target) {
			failure = 'This prompt no longer exists. Save it as a new prompt instead.';
			onMissing(target);
			// Saving again then creates it.
			target = null;
			return;
		}
		failure = formatErrorForUi(error);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		failure = null;
		const parsed = parsePrompt({ name, systemPrompt, userMessage });
		errors = parsed.ok ? { name: null, text: null } : parsed.errors;
		if (!parsed.ok) return;

		saving = true;
		const result = await savePrompt({ projectId: draft.projectId, target, values: parsed.values });
		saving = false;
		if (result.ok) onSaved(result.data);
		else showFailure(result.error);
	}
</script>

<form onsubmit={submit} novalidate class="flex min-h-0 flex-1 flex-col">
	<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
		<div>
			<label for="prompt-name" class="mb-1.5 block text-[13px] text-fg-muted">Name</label>
			<Input
				id="prompt-name"
				bind:value={name}
				autocomplete="off"
				readonly={saving}
				class="read-only:bg-canvas"
				aria-invalid={errors.name !== null}
				aria-describedby={errors.name ? 'prompt-name-error' : undefined}
				{@attach focusOnOpen}
			/>
			{#if errors.name}
				<p id="prompt-name-error" role="alert" class="mt-1.5 text-[13px] text-danger-fg">
					{errors.name}
				</p>
			{/if}
		</div>

		<div class="grid min-h-60 flex-1 grid-cols-2 gap-4">
			<div class="flex min-h-0 flex-col gap-1.5">
				<label for="prompt-system" class="text-[13px] text-fg-muted">System prompt</label>
				<Textarea
					id="prompt-system"
					bind:value={systemPrompt}
					readonly={saving}
					placeholder="No system prompt"
					aria-describedby="prompt-system-note {errors.text ? 'prompt-text-error' : ''}"
					class="min-h-0 flex-1"
				/>
				<p id="prompt-system-note" role="status" class="text-[13px] text-warning-fg empty:hidden">
					{hasSystemVariables ? SYSTEM_PROMPT_NOTE : ''}
				</p>
			</div>
			<div class="flex min-h-0 flex-col gap-1.5">
				<label for="prompt-message" class="text-[13px] text-fg-muted">User message</label>
				<Textarea
					id="prompt-message"
					bind:value={userMessage}
					readonly={saving}
					aria-describedby="prompt-message-hint {draft.isCopied
						? 'prompt-message-note'
						: ''} {errors.text ? 'prompt-text-error' : ''}"
					class="min-h-0 flex-1"
				/>
				<VariableHint id="prompt-message-hint" text={userMessage} />
				{#if draft.isCopied}
					<p id="prompt-message-note" class="text-[13px] text-fg-muted">
						Copied from your chat. Remove any test data before saving.
					</p>
				{/if}
			</div>
		</div>

		{#if errors.text}
			<p id="prompt-text-error" role="alert" class="text-[13px] text-danger-fg">{errors.text}</p>
		{/if}
		{#if failure}
			<p role="alert" class="rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">
				{failure}
			</p>
		{/if}
	</div>
	<div class="flex justify-end gap-2 border-t border-line-subtle px-5 py-3">
		<Button variant="secondary" type="button" onclick={onCancel} disabled={saving} class="h-9">
			Cancel
		</Button>
		<Button type="submit" disabled={saving} class="h-9">Save</Button>
	</div>
</form>
