<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ModelOption } from '$lib/types/models';
	import type { SvelteMap } from 'svelte/reactivity';
	import SearchPicker from '$lib/components/ui/SearchPicker.svelte';

	interface Props {
		trigger?: Snippet<[{ props: Record<string, unknown> }]>;
		modelsByProvider: SvelteMap<string, ModelOption[]>;
		selectedModelId: string;
		onSelect: (modelId: string) => void;
		notes?: string[];
		isDisabled?: (modelId: string) => boolean;
	}

	let {
		trigger = defaultTrigger,
		modelsByProvider,
		selectedModelId,
		onSelect,
		notes = [],
		isDisabled = () => false
	}: Props = $props();

	let groups = $derived(
		[...modelsByProvider].map(([label, models]) => ({
			label,
			options: models.map((m) => ({ value: m.id, label: m.name, disabled: isDisabled(m.id) }))
		}))
	);

	let selectedModelName = $derived(
		[...modelsByProvider.values()].flat().find((m) => m.id === selectedModelId)?.name
	);
</script>

{#snippet defaultTrigger({ props }: { props: Record<string, unknown> })}
	<button
		type="button"
		{...props}
		class="flex max-w-40 cursor-pointer items-center gap-1 truncate rounded-lg border border-line bg-raised px-3 py-1.5 text-sm text-fg transition-colors outline-none hover:bg-hover focus-visible:border-accent-fg"
	>
		<span class="truncate">{selectedModelName ?? 'Select model'}</span>
		<svg
			class="h-4 w-4 shrink-0 text-fg-muted"
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>
{/snippet}

<SearchPicker
	{trigger}
	{groups}
	value={selectedModelId}
	{onSelect}
	{notes}
	placeholder="Search models..."
	emptyText="No models found"
/>
