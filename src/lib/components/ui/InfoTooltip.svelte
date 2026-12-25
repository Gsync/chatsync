<script lang="ts">
	import Info from '@lucide/svelte/icons/info';
	import type { Snippet } from 'svelte';

	let { label, children }: { label: string; children: Snippet } = $props();

	const id = $props.id();
	let tooltip: HTMLDivElement | undefined = $state();

	function show() {
		if (!tooltip?.matches(':popover-open')) tooltip?.showPopover();
	}

	function hide() {
		tooltip?.hidePopover();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !tooltip?.matches(':popover-open')) return;
		e.stopPropagation();
		hide();
	}
</script>

<!-- Capture runs before the drawer's own Escape listener, so Escape closes only the tooltip. -->
<svelte:document onkeydowncapture={handleKeydown} />

<span class="inline-flex" role="presentation" onmouseenter={show} onmouseleave={hide}>
	<button
		type="button"
		class="cursor-help rounded-full p-1 text-zinc-400 transition-colors hover:text-zinc-200 focus-visible:ring-1 focus-visible:ring-emerald-500 focus-visible:outline-none"
		style:anchor-name="--{id}"
		aria-label={label}
		aria-describedby={id}
		onfocus={show}
		onblur={hide}
	>
		<Info class="h-4 w-4" />
	</button>
	<div
		bind:this={tooltip}
		{id}
		role="tooltip"
		popover="manual"
		style:position-anchor="--{id}"
		class="m-0 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm font-normal text-zinc-200 shadow-lg [position-area:bottom_center] [position-try-fallbacks:flip-block,bottom_span-left,bottom_span-right]"
	>
		{@render children()}
	</div>
</span>
