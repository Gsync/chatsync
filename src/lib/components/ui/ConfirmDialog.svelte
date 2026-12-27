<script lang="ts">
	import { AlertDialog } from 'bits-ui';
	import Button from './Button.svelte';

	interface Props {
		open: boolean;
		title?: string;
		message?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		confirmVariant?: 'danger' | 'primary';
		error?: string | null;
		busy?: boolean;
		returnFocusTo?: HTMLElement;
		onconfirm: () => void;
		oncancel: () => void;
	}

	let {
		open = $bindable(false),
		title = 'Are you sure?',
		message = '',
		confirmLabel = 'Delete',
		cancelLabel = 'Cancel',
		confirmVariant = 'danger',
		error = null,
		busy = false,
		returnFocusTo,
		onconfirm,
		oncancel
	}: Props = $props();

	function setOpen(next: boolean) {
		if (!next && !busy) oncancel();
	}

	function handleCloseAutoFocus(event: Event) {
		if (!returnFocusTo) return;
		event.preventDefault();
		returnFocusTo.focus();
	}
</script>

<AlertDialog.Root bind:open={() => open, setOpen}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
		<AlertDialog.Content
			interactOutsideBehavior="close"
			onCloseAutoFocus={handleCloseAutoFocus}
			class="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-6 shadow-xl focus:outline-none"
		>
			<AlertDialog.Title class="text-base font-semibold text-fg">{title}</AlertDialog.Title>
			{#if message}
				<AlertDialog.Description class="mt-2 text-sm wrap-anywhere text-fg-muted">
					{message}
				</AlertDialog.Description>
			{/if}
			{#if error}
				<p role="alert" class="mt-3 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">
					{error}
				</p>
			{/if}
			<div class="mt-5 flex justify-end gap-3">
				<AlertDialog.Cancel>
					{#snippet child({ props })}
						<Button variant="secondary" {...props} disabled={busy} class="h-11 md:h-9"
							>{cancelLabel}</Button
						>
					{/snippet}
				</AlertDialog.Cancel>
				<Button variant={confirmVariant} onclick={onconfirm} disabled={busy} class="h-11 md:h-9"
					>{confirmLabel}</Button
				>
			</div>
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
