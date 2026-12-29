<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Select from '$lib/components/ui/Select.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import { getPrompts } from '$lib/state/prompts.svelte';
	import type { TestCaseErrors } from '$lib/utils/dataset';
	import {
		addNames,
		findNameError,
		listDraftNames,
		listNeededNames,
		removeName,
		setDraftValue,
		type InputsDraft
	} from '$lib/utils/testCaseDraft';
	import { findVariables, getValue } from '$lib/utils/variables';

	interface Props {
		draft: InputsDraft;
		errors: TestCaseErrors;
		saving: boolean;
	}

	let { draft = $bindable(), errors, saving }: Props = $props();

	const id = $props.id();
	const LABEL = 'text-[13px] text-fg-muted';
	const ERROR = 'text-[13px] text-danger-fg';

	let names = $derived(listDraftNames(draft));
	let neededNames = $derived(listNeededNames(draft));
	let prompts = $derived(
		getPrompts().filter(({ userMessage }) => findVariables(userMessage).length > 0)
	);
	let newName = $state('');
	let nameError = $state<string | null>(null);
	let promptId = $state('');
	let newNameInput: HTMLInputElement | undefined;

	function valueId(name: string): string {
		return `${id}-value-${name}`;
	}

	async function addValue() {
		if (saving) return;
		const name = newName.trim();
		nameError = findNameError(draft, name);
		if (nameError) {
			newNameInput?.focus();
			return;
		}
		draft = addNames(draft, [name]);
		newName = '';
		await tick();
		document.getElementById(valueId(name))?.focus();
	}

	// Enter would save the whole form.
	function addOnEnter(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		addValue();
	}

	function removeValue(name: string) {
		draft = removeName(draft, name);
		newNameInput?.focus();
	}

	async function addPromptNames(chosenId: string) {
		const prompt = prompts.find((option) => option.id === chosenId);
		if (prompt) draft = addNames(draft, findVariables(prompt.userMessage));
		// The choice must reach the list before it can be cleared, so the same prompt can be used again.
		await tick();
		promptId = '';
	}
</script>

<div class="flex flex-col gap-1.5">
	<label for="{id}-kind" class={LABEL}>Message</label>
	<Select
		id="{id}-kind"
		bind:value={() => draft.kind, (kind) => (draft = { ...draft, kind })}
		disabled={saving}
		class="w-full md:w-72"
	>
		<option value="plain">Plain text</option>
		<option value="template">Template with variables</option>
		<option value="none">No message</option>
	</Select>
	{#if draft.kind !== 'none'}
		<Textarea
			bind:value={() => draft.text, (text) => (draft = { ...draft, text })}
			readonly={saving}
			aria-label={draft.kind === 'plain' ? 'Message text' : 'Message template'}
			aria-invalid={errors.message !== undefined}
			aria-describedby={errors.message ? `${id}-message-error` : undefined}
			class="block field-sizing-content max-h-80 min-h-28 w-full"
		/>
	{/if}
	{#if errors.message}
		<p id="{id}-message-error" role="alert" class={ERROR}>{errors.message}</p>
	{/if}
</div>

<!-- Focusable, so an error about all values can be shown here. -->
<div
	role="group"
	tabindex="-1"
	aria-labelledby="{id}-values"
	aria-describedby="{id}-values-help {errors.values ? `${id}-values-error` : ''}"
	data-invalid={errors.values !== undefined}
	class="flex flex-col gap-3 focus:outline-none"
>
	<div class="flex flex-col gap-1.5">
		<h3 id="{id}-values" class="font-semibold text-fg">Values</h3>
		<p id="{id}-values-help" class={LABEL}>
			Empty fields aren't saved. Past runs and the original reply keep their own copies.
		</p>
		{#if errors.values}
			<p id="{id}-values-error" role="alert" class={ERROR}>{errors.values}</p>
		{/if}
	</div>

	{#each names as name (name)}
		{@const isNeeded = neededNames.includes(name)}
		{@const isMissing = isNeeded && !getValue(draft.values, name).trim()}
		<div class="flex flex-col gap-1.5">
			<div class="flex min-h-8 items-center gap-2">
				<label
					for={valueId(name)}
					class="min-w-0 flex-1 font-mono text-[13px] wrap-anywhere text-fg"
				>
					{name}
				</label>
				{#if !isNeeded}
					<IconButton
						size="sm"
						type="button"
						disabled={saving}
						onclick={() => removeValue(name)}
						title="Remove {name}"
						aria-label="Remove {name}"
						class="h-11 w-11 md:h-8 md:w-8"
					>
						<X class="h-4 w-4" />
					</IconButton>
				{/if}
			</div>
			<Textarea
				id={valueId(name)}
				bind:value={
					() => getValue(draft.values, name), (value) => (draft = setDraftValue(draft, name, value))
				}
				rows={1}
				readonly={saving}
				aria-describedby={isMissing ? `${valueId(name)}-missing` : undefined}
				class="block field-sizing-content max-h-60 min-h-9.5 w-full"
			/>
			{#if isMissing}
				<p id="{valueId(name)}-missing" class="text-[13px] text-warning-fg">No value yet</p>
			{/if}
		</div>
	{/each}

	<div class="grid gap-4 md:grid-cols-2">
		<div class="flex flex-col gap-1.5">
			<label for="{id}-new-name" class={LABEL}>Name of a new value</label>
			<div class="flex gap-2">
				<Input
					id="{id}-new-name"
					bind:value={newName}
					onkeydown={addOnEnter}
					autocomplete="off"
					readonly={saving}
					class="min-w-0 font-mono read-only:bg-canvas"
					aria-invalid={nameError !== null}
					aria-describedby={nameError ? `${id}-name-error` : undefined}
					{@attach (input: HTMLInputElement) => {
						newNameInput = input;
					}}
				/>
				<Button
					variant="secondary"
					type="button"
					onclick={addValue}
					disabled={saving}
					class="shrink-0"
				>
					Add value
				</Button>
			</div>
			{#if nameError}
				<p id="{id}-name-error" role="alert" class={ERROR}>{nameError}</p>
			{/if}
		</div>
		{#if prompts.length > 0}
			<div class="flex flex-col gap-1.5">
				<label for="{id}-prompt" class={LABEL}>Use variables from prompt</label>
				<Select
					id="{id}-prompt"
					bind:value={promptId}
					onchange={(event) => addPromptNames(event.currentTarget.value)}
					disabled={saving}
					class="w-full"
				>
					<option value="" disabled>Choose a prompt</option>
					{#each prompts as prompt (prompt.id)}
						<option value={prompt.id}>{prompt.name}</option>
					{/each}
				</Select>
			</div>
		{/if}
	</div>
</div>
