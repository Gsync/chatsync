<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { Dialog } from 'bits-ui';
	import IconButton from './IconButton.svelte';

	interface Props {
		open: boolean;
		title: string;
		onClose: () => void;
		size?: 'sm' | 'lg';
		returnFocusTo?: HTMLElement;
		// Calling preventDefault() keeps the dialog open.
		onEscape?: (event: KeyboardEvent) => void;
		children: Snippet;
	}

	let { open, title, onClose, size = 'lg', returnFocusTo, onEscape, children }: Props = $props();

	const sizes = {
		sm: 'top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line',
		lg: 'inset-0 md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(720px,calc(100dvh-3rem))] md:w-[min(1040px,calc(100%-3rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:border md:border-line'
	};

	function setOpen(next: boolean) {
		if (!next) onClose();
	}

	function handleCloseAutoFocus(event: Event) {
		if (!returnFocusTo) return;
		event.preventDefault();
		returnFocusTo.focus();
	}
</script>

<Dialog.Root bind:open={() => open, setOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" />
		<Dialog.Content
			onCloseAutoFocus={handleCloseAutoFocus}
			onEscapeKeydown={onEscape}
			class="fixed z-50 flex flex-col overflow-hidden bg-surface shadow-xl focus:outline-none {sizes[
				size
			]}"
		>
			<div class="flex items-center justify-between border-b border-line-subtle py-2.5 pr-3 pl-6">
				<Dialog.Title class="min-w-0 truncate text-base font-semibold text-fg">{title}</Dialog.Title
				>
				<Dialog.Close>
					{#snippet child({ props })}
						<IconButton {...props} aria-label="Close" class="h-11 w-11 md:h-10 md:w-10">
							<X class="h-5 w-5" />
						</IconButton>
					{/snippet}
				</Dialog.Close>
			</div>
			{@render children()}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
