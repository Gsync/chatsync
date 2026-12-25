<script lang="ts">
	import type { ModelOption } from '$lib/types/models';
	import { SvelteMap } from 'svelte/reactivity';

	interface Props {
		popoverId?: string;
		modelsByProvider: SvelteMap<string, ModelOption[]>;
		selectedModelId: string;
		onSelect: (modelId: string) => void;
		notes?: string[];
		isDisabled?: (modelId: string) => boolean;
	}

	let {
		popoverId,
		modelsByProvider,
		selectedModelId,
		onSelect,
		notes = [],
		isDisabled = () => false
	}: Props = $props();

	let open = $state(false);
	let search = $state('');
	let searchInput: HTMLInputElement | undefined = $state();
	let containerEl: HTMLDivElement | undefined = $state();

	let selectedModelName = $derived.by(() => {
		for (const models of modelsByProvider.values()) {
			const found = models.find((m) => m.id === selectedModelId);
			if (found) return found.name;
		}
		return '';
	});

	let filtered = $derived.by(() => {
		const q = search.toLowerCase();
		const result = new SvelteMap<string, ModelOption[]>();
		for (const [provider, models] of modelsByProvider) {
			const matches = q ? models.filter((m) => m.name.toLowerCase().includes(q)) : models;
			if (matches.length > 0) result.set(provider, matches);
		}
		return result;
	});

	function setOpen(value: boolean) {
		open = value;
		if (open) {
			search = '';
			requestAnimationFrame(() => searchInput?.focus());
		}
	}

	function select(modelId: string) {
		if (popoverId) containerEl?.hidePopover();
		onSelect(modelId);
		open = false;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			open = false;
		}
	}

	function handleClickOutside(e: MouseEvent) {
		if (open && containerEl && !containerEl.contains(e.target as Node)) {
			open = false;
		}
	}
</script>

<svelte:document
	onclick={popoverId ? undefined : handleClickOutside}
	onkeydown={popoverId ? undefined : handleKeydown}
/>

<div
	bind:this={containerEl}
	id={popoverId}
	popover={popoverId ? 'auto' : undefined}
	ontoggle={popoverId ? (event) => setOpen(event.newState === 'open') : undefined}
	class={popoverId
		? 'm-0 mb-1 w-64 rounded-lg bg-zinc-800 text-inherit shadow-lg [position-area:top_center] [position-try-fallbacks:flip-block,top_span-left,bottom_span-left,top_span-right,bottom_span-right]'
		: 'relative'}
>
	{#if !popoverId}
		<button
			type="button"
			onclick={() => setOpen(!open)}
			class="flex max-w-40 cursor-pointer items-center gap-1 truncate rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 transition-colors outline-none hover:bg-zinc-700 focus:border-zinc-600"
		>
			<span class="truncate">{selectedModelName || 'Select model'}</span>
			<svg
				class="h-4 w-4 shrink-0 text-zinc-400"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
			</svg>
		</button>
	{/if}

	{#if open}
		<div
			class="max-h-80 w-64 overflow-auto rounded-lg border border-zinc-700 bg-zinc-800 shadow-lg {popoverId ? '' : 'absolute top-full left-0 z-50 mt-1'}"
		>
			<div class="sticky top-0 border-b border-zinc-700 bg-zinc-800 p-2">
				<input
					bind:this={searchInput}
					bind:value={search}
					type="text"
					placeholder="Search models..."
					class="w-full rounded border border-zinc-600 bg-zinc-900 px-2 py-1 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
				/>
			</div>
			{#each notes as note (note)}
				<p class="px-3 pt-2 text-xs text-zinc-400">{note}</p>
			{/each}
			{#each [...filtered] as [provider, models] (provider)}
				<div class="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
					{provider}
				</div>
				{#each models as option (option.id)}
					<button
						type="button"
						onclick={() => select(option.id)}
						disabled={isDisabled(option.id)}
						class="w-full cursor-pointer truncate px-3 py-1.5 text-left text-sm transition-colors disabled:pointer-events-none disabled:text-zinc-600 {option.id ===
						selectedModelId
							? 'bg-zinc-700 text-zinc-100'
							: 'text-zinc-300 hover:bg-zinc-700/50 hover:text-zinc-100'}"
					>
						{option.name}
					</button>
				{/each}
			{/each}
			{#if filtered.size === 0}
				<div class="px-3 py-4 text-center text-sm text-zinc-500">No models found</div>
			{/if}
		</div>
	{/if}
</div>
