<script lang="ts">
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

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			oncancel();
		}
	}

	function handleBackdropClick(e: MouseEvent) {
		if (e.target === e.currentTarget) {
			oncancel();
		}
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
		role="dialog"
		tabindex="-1"
		aria-modal="true"
		aria-labelledby="confirm-dialog-title"
		onclick={handleBackdropClick}
		onkeydown={handleKeydown}
	>
		<div class="mx-4 w-full max-w-sm rounded-xl border border-zinc-700 bg-zinc-900 p-6 shadow-xl">
			<h3 id="confirm-dialog-title" class="text-base font-semibold text-zinc-100">{title}</h3>
			{#if message}
				<p class="mt-2 text-sm text-zinc-400">{message}</p>
			{/if}
			<div class="mt-5 flex justify-end gap-3">
				<Button variant="secondary" onclick={oncancel}>{cancelLabel}</Button>
				<Button
					variant="primary"
					class="!bg-red-600 hover:!bg-red-700"
					onclick={onconfirm}>{confirmLabel}</Button
				>
			</div>
		</div>
	</div>
{/if}
