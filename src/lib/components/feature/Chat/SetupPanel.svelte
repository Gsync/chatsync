<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import PromptDialog from '$lib/components/feature/Prompts/PromptDialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import SidePanel from '$lib/components/ui/SidePanel.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import {
		closePanel,
		forgetSelectedPrompt,
		getFillCount,
		getInputValue,
		getInvalidField,
		getSelectedPrompt,
		getSystemPrompt,
		getTemperature,
		getVariableNames,
		isPanelOpen,
		isTemperatureUnreadable,
		setSystemPrompt,
		setTemperature,
		setTemperatureUnreadable,
		applySavedPrompt
	} from '$lib/state/chatSetup.svelte';
	import {
		getFirstRequest,
		hasChatStarted,
		requestNewChatWithSameSetup
	} from '$lib/state/chatStore.svelte';
	import type { Prompt } from '$lib/types/database';
	import { cleanText, TEMPERATURE_INVALID, TEXT_TOO_LONG } from '$lib/utils/chatSettings';
	import type { PromptDraft } from '$lib/utils/prompt';
	import { findVariables, SYSTEM_PROMPT_NOTE } from '$lib/utils/variables';
	import { untrack } from 'svelte';
	import PromptPicker from './PromptPicker.svelte';

	interface Props {
		id: string;
		projectId: string;
		trigger?: HTMLElement;
		beside?: HTMLElement;
	}

	let { id, projectId, trigger, beside }: Props = $props();

	let draft = $state.raw<PromptDraft | null>(null);
	let selected = $derived(getSelectedPrompt());

	let isLocked = $derived(hasChatStarted());
	let isTooLong = $derived(getInvalidField() === 'system-prompt');
	let isTemperatureInvalid = $derived(getInvalidField() === 'temperature');
	let hasSystemVariables = $derived(findVariables(getSystemPrompt()).length > 0);
	let systemPromptField: HTMLTextAreaElement | undefined;
	let temperatureField: HTMLInputElement | undefined;

	$effect(() => {
		getFillCount();
		if (isPanelOpen() && systemPromptField) systemPromptField.scrollTop = 0;
	});

	// Text such as "1e" counts as no value, so binding alone wouldn't remove it when a chat opens.
	// Runs only on a fill: while typing, the value turns null before the text is marked unreadable.
	$effect(() => {
		getFillCount();
		const isEmpty = untrack(() => getTemperature() === null && !isTemperatureUnreadable());
		if (isEmpty && temperatureField) temperatureField.value = '';
	});

	function getDraftRequest() {
		return { text: cleanText(getInputValue()), isTemplate: getVariableNames().length > 0 };
	}

	// A template has no test data in it, so it is used even when a prompt is selected. Any other text
	// may have some, so a selected prompt keeps its own message.
	function openForm(target: Prompt | null) {
		const { text, isTemplate } = getFirstRequest() ?? getDraftRequest();
		const kept = isTemplate ? null : selected;
		draft = {
			title: target ? 'Update prompt' : 'Save prompt',
			projectId,
			target,
			values: {
				name: target?.name ?? '',
				systemPrompt: cleanText(getSystemPrompt()),
				userMessage: kept ? kept.userMessage : text
			},
			isCopied: !isTemplate && !selected && text !== ''
		};
	}

	function takeSaved(prompt: Prompt) {
		applySavedPrompt(prompt, { hasStarted: isLocked, keepsEdits: false });
	}

	function unlock() {
		requestNewChatWithSameSetup(systemPromptField);
	}
</script>

<SidePanel
	{id}
	{trigger}
	{beside}
	open={isPanelOpen()}
	title="Prompt & settings"
	onClose={closePanel}
>
	{#if isLocked}
		<div class="flex items-center gap-2 rounded-lg bg-raised px-3 py-2.5 text-[13px] text-fg">
			<Lock class="h-4 w-4 shrink-0" />
			<span class="flex-1">Start a new chat to make changes.</span>
			<button type="button" onclick={unlock} class="cursor-pointer text-accent-fg hover:underline">
				New chat
			</button>
		</div>
	{/if}

	<div class="shrink-0 space-y-1.5 border-b border-line-subtle pb-3.5">
		<div class="flex items-center gap-2">
			<label for="temperature" class="flex-1 text-[13px] text-fg-muted">Temperature</label>
			<div class="w-35">
				<Input
					id="temperature"
					type="number"
					min="0"
					max="2"
					step="0.1"
					placeholder="Model default"
					bind:value={getTemperature, setTemperature}
					oninput={(event) => setTemperatureUnreadable(event.currentTarget.validity.badInput)}
					readonly={isLocked}
					aria-invalid={isTemperatureInvalid}
					aria-describedby="temperature-help {isTemperatureInvalid ? 'temperature-error' : ''}"
					class="read-only:bg-canvas"
					{@attach (node: HTMLInputElement) => {
						temperatureField = node;
					}}
				/>
			</div>
		</div>
		{#if isTemperatureInvalid}
			<p id="temperature-error" role="alert" class="text-[13px] text-danger-fg">
				{TEMPERATURE_INVALID}
			</p>
		{/if}
		<p id="temperature-help" class="text-[13px] text-fg-muted">
			0 to 2. Lower is more predictable. Higher is more varied. Applies to every model. Some models
			ignore it.
		</p>
	</div>

	<PromptPicker disabled={isLocked} />

	<div class="flex min-h-45 flex-1 flex-col gap-1.5">
		<label for="system-prompt" class="text-[13px] text-fg-muted">System prompt</label>
		<Textarea
			id="system-prompt"
			bind:value={getSystemPrompt, setSystemPrompt}
			readonly={isLocked}
			placeholder="No system prompt"
			aria-invalid={isTooLong}
			aria-describedby="system-prompt-note {isTooLong ? 'system-prompt-error' : ''}"
			class="min-h-0 flex-1"
			{@attach (node) => {
				systemPromptField = node;
			}}
		/>
	</div>
	<p id="system-prompt-note" role="status" class="text-[13px] text-warning-fg empty:hidden">
		{hasSystemVariables ? SYSTEM_PROMPT_NOTE : ''}
	</p>
	{#if isTooLong}
		<p id="system-prompt-error" role="alert" class="text-[13px] text-danger-fg">{TEXT_TOO_LONG}</p>
	{/if}
	<div class="flex shrink-0 gap-2">
		<Button variant="secondary" onclick={() => openForm(null)} class="h-9">
			Save as new prompt
		</Button>
		{#if selected}
			<Button variant="secondary" onclick={() => openForm(selected)} class="h-9">
				Update prompt
			</Button>
		{/if}
	</div>
</SidePanel>

<PromptDialog
	{draft}
	onSaved={takeSaved}
	onMissing={(prompt) => forgetSelectedPrompt(prompt.id)}
	onClose={() => (draft = null)}
/>
