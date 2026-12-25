<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		action,
		footer,
		children
	}: {
		title: string;
		description: string;
		action?: Snippet;
		footer?: Snippet;
		children: Snippet;
	} = $props();
</script>

<div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
	<div class="mb-3 flex items-start justify-between gap-4">
		<div>
			<h2 class="text-base font-semibold text-fg">{title}</h2>
			<p class="mt-1 text-sm text-fg-muted">{description}</p>
		</div>
		{@render action?.()}
	</div>
	{@render children()}
</div>

{#if footer}
	<div class="flex justify-end gap-2 border-t border-line-subtle px-4 py-3 md:px-6">
		{@render footer()}
	</div>
{/if}
