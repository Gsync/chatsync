<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import type { Prompt } from '$lib/types/database';
	import type { PromptDraft } from '$lib/utils/prompt';
	import PromptForm from './PromptForm.svelte';

	interface Props {
		draft: PromptDraft | null;
		onSaved?: (prompt: Prompt) => void;
		onMissing?: (prompt: Prompt) => void;
		onClose: () => void;
	}

	let { draft, onSaved, onMissing, onClose }: Props = $props();

	let form = $state<PromptForm>();
	let confirmingDiscard = $state(false);

	export function hasUnsavedWork(): boolean {
		return Boolean(form?.isSaving() || form?.hasUnsavedChanges());
	}

	function requestClose() {
		if (form?.isSaving()) return;
		if (form?.hasUnsavedChanges()) confirmingDiscard = true;
		else onClose();
	}

	// The browser's Back button. A save is left to finish, so it can't end up in another project.
	beforeNavigate((navigation) => {
		if (!draft || navigation.willUnload) return;
		if (hasUnsavedWork()) navigation.cancel();
		requestClose();
	});

	function discard() {
		confirmingDiscard = false;
		onClose();
	}

	function saved(prompt: Prompt) {
		showToast(prompt.id === draft?.target?.id ? 'Prompt updated' : 'Prompt saved', 'success');
		onSaved?.(prompt);
		onClose();
	}
</script>

<Modal open={draft !== null} title={draft?.title ?? ''} onClose={requestClose}>
	{#if draft}
		<PromptForm
			bind:this={form}
			{draft}
			onSaved={saved}
			onMissing={(prompt) => onMissing?.(prompt)}
			onCancel={requestClose}
		/>
	{/if}
</Modal>

<ConfirmDialog
	open={confirmingDiscard}
	title="Discard unsaved changes?"
	confirmLabel="Discard"
	onconfirm={discard}
	oncancel={() => (confirmingDiscard = false)}
/>
