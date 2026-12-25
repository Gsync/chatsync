<script lang="ts">
	import { AlertDialog } from 'bits-ui';
	import Button from './Button.svelte';

	interface Props {
		open: boolean;
		title?: string;
		message?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		onconfirm: () => void;
		oncancel: () => void;
	}

	let {
		open = $bindable(false),
		title = 'Are you sure?',
		message = '',
		confirmLabel = 'Delete',
		cancelLabel = 'Cancel',
		onconfirm,
		oncancel
	}: Props = $props();

	function handleOpenChange(next: boolean) {
		if (!next) oncancel();
	}
</script>

<AlertDialog.Root bind:open onOpenChange={handleOpenChange}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
		<AlertDialog.Content
			interactOutsideBehavior="close"
			class="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-6 shadow-xl focus:outline-none"
		>
			<AlertDialog.Title class="text-base font-semibold text-fg">{title}</AlertDialog.Title>
			{#if message}
				<AlertDialog.Description class="mt-2 text-sm text-fg-muted">
					{message}
				</AlertDialog.Description>
			{/if}
			<div class="mt-5 flex justify-end gap-3">
				<AlertDialog.Cancel>
					{#snippet child({ props })}
						<Button variant="secondary" {...props}>{cancelLabel}</Button>
					{/snippet}
				</AlertDialog.Cancel>
				<Button variant="danger" onclick={onconfirm}>{confirmLabel}</Button>
			</div>
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
