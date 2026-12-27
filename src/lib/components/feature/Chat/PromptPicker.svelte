<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Dropdown from '$lib/components/ui/Dropdown.svelte';
	import DropdownItem from '$lib/components/ui/DropdownItem.svelte';
	import { getSelectedPrompt, isPromptEdited, choosePrompt } from '$lib/state/chatSetup.svelte';
	import { getPrompts, getPromptsStatus } from '$lib/state/prompts.svelte';

	let { disabled }: { disabled: boolean } = $props();

	let selected = $derived(getSelectedPrompt());
	let label = $derived(
		selected ? `${selected.name}${isPromptEdited() ? ' (edited)' : ''}` : 'No prompt'
	);
	let options = $derived([null, ...getPrompts()]);
	let triggerElement = $state<HTMLElement>();
</script>

<Dropdown side="bottom">
	{#snippet trigger({ props })}
		<button
			{...props}
			bind:this={triggerElement}
			type="button"
			{disabled}
			title={label}
			class="flex h-9 w-full shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-line bg-raised px-3 text-left text-sm font-medium text-fg transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
		>
			<span class="sr-only">Prompt:</span>
			<span class="min-w-0 flex-1 truncate">{label}</span>
			<ChevronDown class="h-4 w-4 shrink-0 text-fg-muted" />
		</button>
	{/snippet}
	<div class="max-h-[min(20rem,40dvh)] overflow-y-auto">
		{#each options as prompt (prompt?.id ?? '')}
			{@const isSelected = prompt?.id === selected?.id}
			<DropdownItem onSelect={() => choosePrompt(prompt, { focusAfter: triggerElement })}>
				<Check class="h-4 w-4 shrink-0 {isSelected ? '' : 'invisible'}" />
				<span class="min-w-0 flex-1 truncate" title={prompt?.name}>
					{prompt?.name ?? 'No prompt'}
				</span>
				{#if isSelected}
					<span class="sr-only">(selected)</span>
				{/if}
			</DropdownItem>
		{/each}
	</div>
</Dropdown>
{#if getPromptsStatus() === 'failed'}
	<p role="alert" class="text-[13px] text-danger-fg">Couldn't load prompts.</p>
{/if}
