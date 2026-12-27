<script lang="ts">
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import type { Attachment } from 'svelte/attachments';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getSetupLabel, isPanelOpen, togglePanel } from '$lib/state/chatSetup.svelte';

	let { panelId, attach }: { panelId: string; attach: Attachment<HTMLElement> } = $props();

	let label = $derived(getSetupLabel());
	let suffix = $derived(label ? `: ${label}` : '');
</script>

<IconButton
	onclick={togglePanel}
	title="Prompt & settings{suffix}"
	aria-label="Prompt and settings{suffix}"
	aria-controls={panelId}
	aria-expanded={isPanelOpen()}
	class="relative shrink-0 border border-line bg-raised hover:bg-hover! aria-expanded:bg-hover"
	{@attach attach}
>
	<SlidersHorizontal class="h-4 w-4" />
	{#if label}
		<span
			class="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-accent-fg"
		></span>
	{/if}
</IconButton>
