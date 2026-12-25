<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { Dialog } from 'bits-ui';
	import IconButton from './IconButton.svelte';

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
			class="fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface shadow-xl focus:outline-none md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(720px,calc(100dvh-3rem))] md:w-[min(1040px,calc(100%-3rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:border md:border-line"
		>
			<div class="flex items-center justify-between border-b border-line-subtle py-2.5 pr-3 pl-6">
				<Dialog.Title class="text-base font-semibold text-fg">{title}</Dialog.Title>
				<Dialog.Close>
					{#snippet child({ props })}
						<IconButton {...props} aria-label="Close">
							<X class="h-5 w-5" />
						</IconButton>
					{/snippet}
				</Dialog.Close>
			</div>
			{@render children()}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
