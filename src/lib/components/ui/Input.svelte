<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		inputSize?: 'sm' | 'md';
	}

	let { value = $bindable(), inputSize = 'md', class: className = '', ...rest }: Props = $props();

	const sizes = {
		sm: 'rounded px-2 py-1',
		md: 'rounded-lg px-3 py-2'
	};
</script>

<input
	bind:value
	class="w-full border border-line bg-raised text-sm text-fg placeholder-fg-subtle focus:border-accent-fg focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 {sizes[
		inputSize
	]} {className}"
	{...rest}
/>
