<script lang="ts">
	import { findVariables } from '$lib/utils/variables';

	let { id, text }: { id: string; text: string } = $props();

	let names = $derived(findVariables(text));
</script>

<p {id} role="status" class="text-[13px] text-fg-muted">
	{#if names.length === 0}
		Use <code class="text-fg">{'{{name}}'}</code> for text that changes, such as
		<code class="text-fg">{'{{ticket}}'}</code>.
	{:else}
		{names.length === 1 ? 'Variable:' : 'Variables:'}
		{#each names as name, index (name)}{index > 0 ? ', ' : ''}<code class="wrap-anywhere text-fg"
				>{name}</code
			>{/each}. You enter {names.length === 1 ? 'its value' : 'their values'} in the Playground.
	{/if}
</p>
