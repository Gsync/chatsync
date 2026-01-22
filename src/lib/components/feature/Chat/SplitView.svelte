<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		left: Snippet;
		right: Snippet;
	}

	let { left, right }: Props = $props();

	let splitPosition = $state(50);
	let isDragging = $state(false);
	let containerEl: HTMLDivElement;

	function handleMouseDown() {
		isDragging = true;
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isDragging || !containerEl) return;
		const rect = containerEl.getBoundingClientRect();
		const x = e.clientX - rect.left;
		const percentage = (x / rect.width) * 100;
		splitPosition = Math.min(Math.max(percentage, 20), 80);
	}

	function handleMouseUp() {
		isDragging = false;
	}
</script>

<svelte:window onmousemove={handleMouseMove} onmouseup={handleMouseUp} />

<div
	bind:this={containerEl}
	class="flex h-full select-none"
	class:cursor-col-resize={isDragging}
>
	<div class="overflow-hidden" style="width: {splitPosition}%">
		{@render left()}
	</div>

	<button
		type="button"
		aria-label="Resize panels"
		onmousedown={handleMouseDown}
		class="group relative w-1 cursor-col-resize border-none bg-zinc-700 p-0 transition-colors hover:bg-emerald-500 focus:outline-none"
		class:bg-emerald-500={isDragging}
	>
		<div
			class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-zinc-600 px-1 py-3 opacity-0 transition-opacity group-hover:opacity-100"
			class:opacity-100={isDragging}
		>
			<div class="flex flex-col gap-1">
				<div class="h-1 w-1 rounded-full bg-zinc-400"></div>
				<div class="h-1 w-1 rounded-full bg-zinc-400"></div>
				<div class="h-1 w-1 rounded-full bg-zinc-400"></div>
			</div>
		</div>
	</button>

	<div class="flex-1 overflow-hidden">
		{@render right()}
	</div>
</div>
