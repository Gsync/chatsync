<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';

	interface Props extends HTMLTextareaAttributes {
		variant?: 'field' | 'plain';
	}

	let { value = $bindable(), variant = 'field', class: className = '', ...rest }: Props = $props();

	const variants = {
		field:
			'rounded-lg border border-line bg-raised px-3 py-2 text-sm focus:border-accent-fg read-only:bg-canvas',
		plain: 'bg-transparent'
	};
</script>

<textarea
	bind:value
	class="resize-none text-fg placeholder-fg-subtle focus:outline-none {variants[
		variant
	]} {className}"
	{...rest}
></textarea>
