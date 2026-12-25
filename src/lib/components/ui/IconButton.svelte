<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		children: Snippet;
		size?: 'sm' | 'md' | 'lg';
		tone?: 'default' | 'accent' | 'danger';
	}

	let { children, size = 'md', tone = 'default', class: className = '', ...rest }: Props = $props();

	const sizes = {
		sm: 'h-8 w-8',
		md: 'h-10 w-10',
		lg: 'h-12 w-12'
	};

	const tones = {
		default: 'text-fg-muted hover:text-fg',
		accent: 'text-accent-fg',
		danger: 'text-danger-fg'
	};
</script>

<button
	class="flex cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-raised disabled:cursor-not-allowed disabled:opacity-30 {sizes[
		size
	]} {tones[tone]} {className}"
	{...rest}
>
	{@render children()}
</button>
