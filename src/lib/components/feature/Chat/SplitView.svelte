<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		left: Snippet;
		right: Snippet;
		middle?: Snippet;
		paneCount?: 2 | 3;
	}

	let { left, right, middle, paneCount = 2 }: Props = $props();

	// 2-pane mode
	let splitPosition = $state(50);

	// 3-pane mode
	let splitPos1 = $state(33.33);
	let splitPos2 = $state(66.66);

	let isDragging = $state<false | 1 | 2>(false);
	let containerEl: HTMLDivElement;

	// Reset positions when pane count changes
	$effect(() => {
		if (paneCount === 3) {
			splitPos1 = 33.33;
			splitPos2 = 66.66;
		} else {
			splitPosition = 50;
		}
	});

	function handleMouseDown1() {
		isDragging = 1;
	}

	function handleMouseDown2() {
		isDragging = 2;
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isDragging || !containerEl) return;
		const rect = containerEl.getBoundingClientRect();
		const percentage = ((e.clientX - rect.left) / rect.width) * 100;

		if (paneCount === 3) {
			if (isDragging === 1) {
				splitPos1 = Math.min(Math.max(percentage, 15), splitPos2 - 15);
			} else {
				splitPos2 = Math.min(Math.max(percentage, splitPos1 + 15), 85);
			}
		} else {
			splitPosition = Math.min(Math.max(percentage, 20), 80);
		}
	}

	function handleMouseUp() {
		isDragging = false;
	}
</script>

<svelte:window onmousemove={handleMouseMove} onmouseup={handleMouseUp} />

{#snippet divider(onmousedown: () => void, active: boolean)}
	<button
		type="button"
		aria-label="Resize panels"
		{onmousedown}
		class="group relative w-1 cursor-col-resize border-none bg-zinc-700 p-0 transition-colors hover:bg-emerald-500 focus:outline-none"
		class:bg-emerald-500={active}
	>
		<div
			class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-zinc-600 px-1 py-3 opacity-0 transition-opacity group-hover:opacity-100"
			class:opacity-100={active}
		>
			<div class="flex flex-col gap-1">
				<div class="h-1 w-1 rounded-full bg-zinc-400"></div>
				<div class="h-1 w-1 rounded-full bg-zinc-400"></div>
				<div class="h-1 w-1 rounded-full bg-zinc-400"></div>
			</div>
		</div>
	</button>
{/snippet}

<div bind:this={containerEl} class="flex h-full select-none" class:cursor-col-resize={isDragging}>
	{#if paneCount === 3 && middle}
		<div class="overflow-hidden" style="width: {splitPos1}%">
			{@render left()}
		</div>

		{@render divider(handleMouseDown1, isDragging === 1)}

		<div class="overflow-hidden" style="width: {splitPos2 - splitPos1}%">
			{@render middle()}
		</div>

		{@render divider(handleMouseDown2, isDragging === 2)}

		<div class="flex-1 overflow-hidden">
			{@render right()}
		</div>
	{:else}
		<div class="overflow-hidden" style="width: {splitPosition}%">
			{@render left()}
		</div>

		{@render divider(handleMouseDown1, isDragging === 1)}

		<div class="flex-1 overflow-hidden">
			{@render right()}
		</div>
	{/if}
</div>
