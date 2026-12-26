<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DropdownMenu } from 'bits-ui';

	interface Props {
		href?: string;
		onSelect?: () => void;
		disabled?: boolean;
		tone?: 'default' | 'danger';
		children: Snippet;
	}

	let { href, onSelect, disabled = false, tone = 'default', children }: Props = $props();

	const tones = {
		default: 'text-fg-muted data-highlighted:text-fg',
		danger: 'text-danger-fg'
	};
</script>

<DropdownMenu.Item
	{onSelect}
	{disabled}
	class="flex min-h-11 w-full cursor-pointer items-center gap-3 px-4 py-2 text-sm outline-none data-disabled:cursor-not-allowed data-disabled:text-fg-subtle data-highlighted:bg-hover md:min-h-0 {tones[
		tone
	]}"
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
