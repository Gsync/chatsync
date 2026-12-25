<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerGhost';
		size?: 'sm' | 'md';
		children: Snippet;
	}

	let {
		variant = 'primary',
		size = 'md',
		children,
		class: className = '',
		...rest
	}: Props = $props();

	const variants = {
		primary: 'bg-accent hover:bg-accent-hover text-white',
		secondary: 'bg-raised hover:bg-hover text-fg border border-line',
		ghost: 'hover:bg-raised text-fg-muted hover:text-fg',
		danger: 'bg-danger hover:bg-danger-hover text-white',
		dangerGhost: 'hover:bg-raised text-danger-fg'
	};

	const sizes = {
		sm: 'rounded px-3 py-1 text-xs',
		md: 'rounded-lg px-4 py-2 text-sm'
	};
</script>

<button
	class="cursor-pointer font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 {sizes[
		size
	]} {variants[variant]} {className}"
	{...rest}
>
	{@render children()}
</button>
