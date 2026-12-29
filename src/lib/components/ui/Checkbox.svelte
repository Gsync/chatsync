<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'type'>;

	let { checked = false, indeterminate = false, class: className = '', ...rest }: Props = $props();
</script>

<input
	type="checkbox"
	{checked}
	{indeterminate}
	class="h-4 w-4 shrink-0 cursor-pointer accent-accent disabled:cursor-not-allowed {className}"
	{...rest}
/>
