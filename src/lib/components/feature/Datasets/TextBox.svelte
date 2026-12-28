<script lang="ts">
	import type { Snippet } from 'svelte';

	let { label, children }: { label: string; children: Snippet } = $props();
</script>

<!-- Focusable, so the keyboard can scroll a long text. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	role="group"
	aria-label={label}
	tabindex="0"
	class="max-h-60 overflow-y-auto rounded-lg border border-line-subtle bg-canvas px-3 py-2.5 wrap-anywhere whitespace-pre-wrap text-fg"
>
	{@render children()}
</div>
