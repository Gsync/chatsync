<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLSelectAttributes } from 'svelte/elements';

	interface Props extends HTMLSelectAttributes {
		selectSize?: 'sm' | 'md';
		children: Snippet;
	}

	let {
		value = $bindable(),
		selectSize = 'md',
		children,
		class: className = '',
		...rest
	}: Props = $props();

	const sizes = {
		sm: 'rounded px-2 py-1',
		md: 'rounded-lg px-3 py-2'
	};
</script>

<select
	bind:value
	class="border border-line bg-raised text-sm text-fg focus:border-accent-fg focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 {sizes[
		selectSize
	]} {className}"
	{...rest}
>
	{@render children()}
</select>
