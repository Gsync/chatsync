<script lang="ts">
	import type { Snippet } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';

	interface Props {
		open: boolean;
		title: string;
		size?: 'sm' | 'lg';
		form: { isSaving: () => boolean; hasUnsavedChanges: () => boolean } | undefined;
		onClose: () => void;
		returnFocusTo?: HTMLElement;
		children: Snippet<[requestClose: () => void]>;
	}

	let {
		open,
		title,
		size = 'sm',
		form,
		onClose,
		returnFocusTo,
		children: content
	}: Props = $props();

	let confirmingDiscard = $state(false);

	function requestClose() {
		if (form?.isSaving()) return;
		if (form?.hasUnsavedChanges()) confirmingDiscard = true;
		else onClose();
	}

	// The browser's Back button. A save is left to finish, so its result is never missed.
	beforeNavigate((navigation) => {
		if (!open || navigation.willUnload) return;
		if (form?.isSaving() || form?.hasUnsavedChanges()) navigation.cancel();
		requestClose();
	});

	function discard() {
		confirmingDiscard = false;
		onClose();
	}
</script>

<Modal {open} {title} {size} onClose={requestClose} {returnFocusTo}>
	{@render content(requestClose)}
</Modal>

<ConfirmDialog
	open={confirmingDiscard}
	title="Discard unsaved changes?"
	confirmLabel="Discard"
	onconfirm={discard}
	oncancel={() => (confirmingDiscard = false)}
/>
