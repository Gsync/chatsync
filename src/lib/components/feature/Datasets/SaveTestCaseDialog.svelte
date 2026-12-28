<script lang="ts">
	import { showToast } from '$lib/components/ui/toast';
	import type { SavedTestCase } from '$lib/types/database';
	import type { TestCaseSource } from '$lib/utils/dataset';
	import FormDialog from './FormDialog.svelte';
	import SaveTestCaseForm from './SaveTestCaseForm.svelte';

	interface Props {
		projectId: string;
		source: TestCaseSource | null;
		onClose: () => void;
	}

	let { projectId, source, onClose }: Props = $props();

	let form = $state<SaveTestCaseForm>();

	function saved({ dataset }: SavedTestCase) {
		showToast(`Test case saved to ${dataset.name}`, 'success');
		onClose();
	}
</script>

<FormDialog open={source !== null} title="Save as Test Case" {form} {onClose}>
	{#snippet children(requestClose)}
		{#if source}
			<SaveTestCaseForm
				bind:this={form}
				{projectId}
				{source}
				onSaved={saved}
				onCancel={requestClose}
			/>
		{/if}
	{/snippet}
</FormDialog>
