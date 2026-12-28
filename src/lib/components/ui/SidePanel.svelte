<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { Popover } from 'bits-ui';
	import IconButton from './IconButton.svelte';

	interface Props {
		id: string;
		open: boolean;
		title: string;
		onClose: () => void;
		trigger?: HTMLElement;
		/** Used together with the panel, so clicking it doesn't close the panel. */
		beside?: HTMLElement;
		children: Snippet;
	}

	let { id, open, title, onClose, trigger, beside, children }: Props = $props();

	function setOpen(next: boolean) {
		if (!next) onClose();
	}

	function closeFromKeyboard() {
		onClose();
		trigger?.focus();
	}

	// The trigger's own click closes the panel. Closing it here as well would open it again.
	function keepOpen(event: PointerEvent) {
		const { target } = event;
		if (!(target instanceof Node)) return;
		if (trigger?.contains(target) || beside?.contains(target)) event.preventDefault();
	}
</script>

<!-- Stays mounted while closed, so an unfinished number in a field isn't lost. -->
<Popover.Root bind:open={() => open, setOpen}>
	<Popover.ContentStatic
		{id}
		forceMount
		trapFocus={false}
		onOpenAutoFocus={(event) => event.preventDefault()}
		onCloseAutoFocus={(event) => event.preventDefault()}
		onEscapeKeydown={() => trigger?.focus()}
		onInteractOutside={keepOpen}
		aria-label={title}
		class="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-line bg-surface shadow-[-12px_0_32px_rgb(0_0_0/0.5)] focus:outline-none min-[68.75rem]:w-105 min-[68.75rem]:border-l"
	>
		{#snippet child({ props })}
			<div {...props} hidden={!open}>
				<div class="flex items-center justify-between py-2.5 pr-2.5 pl-4">
					<h2 class="text-sm font-semibold text-fg">{title}</h2>
					<IconButton onclick={closeFromKeyboard} aria-label="Close panel">
						<X class="h-4 w-4" />
					</IconButton>
				</div>
				<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-4">
					{@render children()}
				</div>
			</div>
		{/snippet}
	</Popover.ContentStatic>
</Popover.Root>
