<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import SidePanel from '$lib/components/ui/SidePanel.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import {
		closePanel,
		getFillCount,
		getInvalidField,
		getSystemPrompt,
		isPanelOpen,
		setSystemPrompt
	} from '$lib/state/chatSetup.svelte';
	import { hasChatStarted, startNewChat } from '$lib/state/chatStore.svelte';
	import { TEXT_TOO_LONG } from '$lib/utils/chatSettings';

	let { id, trigger }: { id: string; trigger?: HTMLElement } = $props();

	let isLocked = $derived(hasChatStarted());
	let isTooLong = $derived(getInvalidField() === 'system-prompt');
	let systemPromptField: HTMLTextAreaElement | undefined;

	$effect(() => {
		getFillCount();
		if (isPanelOpen() && systemPromptField) systemPromptField.scrollTop = 0;
	});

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
</SidePanel>
