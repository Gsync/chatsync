<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		variant?: 'primary' | 'secondary' | 'ghost';
		children: Snippet;
	}

	let { variant = 'primary', children, class: className = '', ...rest }: Props = $props();

	const variants = {
		primary: 'bg-emerald-600 hover:bg-emerald-700 text-white',
		secondary: 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700',
		ghost: 'hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100'
	};
</script>

<button
	class="rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 {variants[
		variant
	]} {className}"
	{...rest}
>
	{@render children()}
</button>
