<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Dialog } from 'bits-ui';

	interface Props {
		open: boolean;
		title: string;
		onClose: () => void;
		children: Snippet;
	}

	let { open, title, onClose, children }: Props = $props();

	function setOpen(next: boolean) {
		if (!next) onClose();
	}
</script>

<Dialog.Root bind:open={() => open, setOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" />
		<Dialog.Content
			class="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-6xl overflow-hidden rounded-t-2xl border border-b-0 border-line-subtle bg-canvas shadow-2xl focus:outline-none"
		>
			<Dialog.Title class="sr-only">{title}</Dialog.Title>
			{@render children()}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
