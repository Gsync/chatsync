<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone: 'danger' | 'warning';
		children: Snippet;
	}

	let { tone, children }: Props = $props();

	const tones = {
		danger: 'border-danger-fg/20 bg-danger-surface text-danger-fg',
		warning: 'border-warning-fg/20 bg-warning-surface text-warning-fg'
	};
</script>

<div
	role={tone === 'danger' ? 'alert' : 'status'}
	class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2 text-sm {tones[
		tone
	]}"
>
	{@render children()}
</div>
