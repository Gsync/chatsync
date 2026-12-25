<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DropdownMenu } from 'bits-ui';

	interface Props {
		href?: string;
		onSelect?: () => void;
		children: Snippet;
	}

	let { href, onSelect, children }: Props = $props();
</script>

<DropdownMenu.Item
	{onSelect}
	class="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-sm text-fg-muted outline-none data-highlighted:bg-hover data-highlighted:text-fg"
>
	{#snippet child({ props })}
		{#if href}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved path -->
			<a {href} {...props}>{@render children()}</a>
		{:else}
			<div {...props}>{@render children()}</div>
		{/if}
	{/snippet}
</DropdownMenu.Item>
