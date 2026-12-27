<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import PromptDialog from '$lib/components/feature/Prompts/PromptDialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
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
		isPanelOpen,
		setSystemPrompt,
		applySavedPrompt
	} from '$lib/state/chatSetup.svelte';
	import { getFirstRequest, hasChatStarted, startNewChat } from '$lib/state/chatStore.svelte';
	import type { Prompt } from '$lib/types/database';
	import { cleanText, TEXT_TOO_LONG } from '$lib/utils/chatSettings';
	import type { PromptDraft } from '$lib/utils/prompt';
	import PromptPicker from './PromptPicker.svelte';

	interface Props {
		id: string;
		projectId: string;
		trigger?: HTMLElement;
	}

	let { id, projectId, trigger }: Props = $props();

	let draft = $state.raw<PromptDraft | null>(null);
	let selected = $derived(getSelectedPrompt());

	let isLocked = $derived(hasChatStarted());
	let isTooLong = $derived(getInvalidField() === 'system-prompt');
	let systemPromptField: HTMLTextAreaElement | undefined;

	$effect(() => {
		getFillCount();
		if (isPanelOpen() && systemPromptField) systemPromptField.scrollTop = 0;
	});

	// With a prompt selected, its own message is used, so test data in the message box stays out.
	function openForm(target: Prompt | null) {
		const copied = getFirstRequest() ?? cleanText(getInputValue());
		draft = {
			title: target ? 'Update prompt' : 'Save prompt',
			projectId,
			target,
			values: {
				name: target?.name ?? '',
				systemPrompt: cleanText(getSystemPrompt()),
				userMessage: selected ? selected.userMessage : copied
			},
			isCopied: !selected && copied !== ''
		};
	}

	function takeSaved(prompt: Prompt) {
		applySavedPrompt(prompt, { hasStarted: isLocked, keepsEdits: false });
	}

	function unlock() {
		startNewChat();
		systemPromptField?.focus();
	}
</script>

<SidePanel {id} {trigger} open={isPanelOpen()} title="Prompt & settings" onClose={closePanel}>
	{#if isLocked}
		<div class="flex items-center gap-2 rounded-lg bg-raised px-3 py-2.5 text-[13px] text-fg">
			<Lock class="h-4 w-4 shrink-0" />
			<span class="flex-1">Start a new chat to make changes.</span>
			<button type="button" onclick={unlock} class="cursor-pointer text-accent-fg hover:underline">
				New chat
			</button>
		</div>
	{/if}

	<PromptPicker disabled={isLocked} />

	<div class="flex min-h-45 flex-1 flex-col gap-1.5">
		<label for="system-prompt" class="text-[13px] text-fg-muted">System prompt</label>
		<Textarea
			id="system-prompt"
			bind:value={getSystemPrompt, setSystemPrompt}
			readonly={isLocked}
			placeholder="No system prompt"
			aria-invalid={isTooLong}
			aria-describedby={isTooLong ? 'system-prompt-error' : undefined}
			class="min-h-0 flex-1"
			{@attach (node) => {
				systemPromptField = node;
			}}
		/>
	</div>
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
