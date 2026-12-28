<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		label: string;
		// Leaves out the height limit, so the text scrolls with what is around it.
		isTall?: boolean;
		children: Snippet;
	}

	let { label, isTall = false, children }: Props = $props();
</script>

<!-- Focusable, so the keyboard can scroll a long text. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	role="group"
	aria-label={label}
	tabindex="0"
	class="rounded-lg border border-line-subtle bg-canvas px-3 py-2.5 wrap-anywhere whitespace-pre-wrap text-fg {isTall
		? ''
		: 'max-h-60 overflow-y-auto'}"
>
	{@render children()}
</div>
