<script lang="ts">
	import type { UIMessage } from 'ai';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		canTryOtherValues,
		isShowingValues,
		toggleValues,
		type MessageMetadata
	} from '$lib/state/chatStore.svelte';
	import { extractTextFromMessage } from '$lib/utils/chatUtils';
	import { findVariables, getValue, splitAtVariables } from '$lib/utils/variables';

	interface Props {
		message: UIMessage<MessageMetadata>;
		turnIndex: number;
		isUnsaved: boolean;
		canSave: boolean;
		onTryOther: () => void;
		onSave: () => void;
	}

	let { message, turnIndex, isUnsaved, canSave, onTryOther, onSave }: Props = $props();

	let filled = $derived(message.metadata?.filled);
	let isFirst = $derived(turnIndex === 0);
	let isOpen = $derived(isShowingValues(turnIndex));
	let canTryOther = $derived(canTryOtherValues());
</script>

<div class="flex justify-end">
	<div
		class="flex min-w-0 flex-col items-end {filled ? 'max-w-full md:max-w-[85%]' : 'max-w-[85%]'}"
	>
		<div class="rounded-2xl bg-accent px-4 py-2 wrap-anywhere whitespace-pre-wrap text-white">
			{#if filled}{#each splitAtVariables(filled.template) as part, index (index)}{#if part.isVariable}<code
							class="rounded bg-black/20 box-decoration-clone px-1 py-px text-[0.93em]"
							>{part.text}</code
						>{:else}{part.text}{/if}{/each}{:else}{extractTextFromMessage(message)}{/if}
		</div>
		{#if filled || isUnsaved || isFirst}
			<div class="mt-1 flex flex-wrap items-center justify-end gap-0.5">
				{#if isUnsaved}
					<p class="text-xs text-fg-subtle {filled ? 'px-2' : ''}">Not saved</p>
				{/if}
				{#if filled}
					<Button
						variant="ghost"
						size="sm"
						onclick={() => toggleValues(turnIndex)}
						aria-expanded={isOpen}
						class="h-8 md:h-6"
					>
						{isOpen ? 'Hide values' : 'Show values'}
					</Button>
					{#if isFirst}
						<Button
							variant="ghost"
							size="sm"
							onclick={onTryOther}
							disabled={!canTryOther}
							title={canTryOther ? undefined : 'Available when the replies finish'}
							class="h-8 md:h-6"
						>
							Try other values
						</Button>
					{/if}
				{/if}
				{#if isFirst && !isUnsaved}
					<Button
						variant="ghost"
						size="sm"
						onclick={onSave}
						disabled={!canSave}
						title={canSave ? undefined : 'Available when the message is saved'}
						class="h-8 md:h-6"
					>
						Save as Test Case
					</Button>
				{/if}
			</div>
		{/if}
		{#if filled && isOpen}
			<dl class="mt-1 grid w-full gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
				{#each findVariables(filled.template) as name (name)}
					<div>
						<dt class="mb-0.5 font-mono text-xs wrap-anywhere text-fg-muted">{name}</dt>
						<!-- Focusable, so the keyboard can scroll a long value. -->
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<dd
							tabindex="0"
							class="max-h-35 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-fg"
						>
							{getValue(filled.values, name)}
						</dd>
					</div>
				{/each}
			</dl>
		{/if}
	</div>
</div>
