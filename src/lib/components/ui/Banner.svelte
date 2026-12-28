<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone: 'danger' | 'warning' | 'neutral';
		children: Snippet;
	}

	let { tone, children }: Props = $props();

	// A neutral banner has no role, because the page that shows it announces what it says.
	const roles = { danger: 'alert', warning: 'status', neutral: undefined };
	const tones = {
		danger: 'border-danger-fg/20 bg-danger-surface text-danger-fg',
		warning: 'border-warning-fg/20 bg-warning-surface text-warning-fg',
		neutral: 'border-line bg-raised text-fg'
	};
</script>

<div
	role={roles[tone]}
	class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2 text-sm {tones[
		tone
	]}"
>
	{@render children()}
</div>
