<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		children: Snippet;
		size?: 'sm' | 'md' | 'lg';
	}

	let { children, size = 'md', class: className = '', ...rest }: Props = $props();

	const sizes = {
		sm: 'h-8 w-8',
		md: 'h-10 w-10',
		lg: 'h-12 w-12'
	};
</script>

<button
	class="cursor-pointer flex items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 {sizes[
		size
	]} {className}"
	{...rest}
>
	{@render children()}
</button>
