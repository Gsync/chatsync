<script lang="ts">
	import { showToast } from '$lib/components/ui/toast';
	import type { TestCaseSummary } from '$lib/types/database';
	import FormDialog from './FormDialog.svelte';
	import TestCaseForm from './TestCaseForm.svelte';

	interface Props {
		projectId: string;
		datasetId: string;
		// Null while the dialog is closed. Without a test case, it adds one.
		target: { testCase: TestCaseSummary | null } | null;
		returnFocusTo?: HTMLElement;
		onClose: () => void;
		onMissing: () => void;
	}

	let { projectId, datasetId, target, returnFocusTo, onClose, onMissing }: Props = $props();

	let form = $state<TestCaseForm>();

	function saved() {
		showToast(target?.testCase ? 'Test case updated' : 'Test case added', 'success');
		onClose();
	}
</script>

<FormDialog
	open={target !== null}
	title={target?.testCase ? 'Edit test case' : 'Add test case'}
	size="lg"
	{form}
	{onClose}
	{returnFocusTo}
>
	{#snippet children(requestClose)}
		{#if target}
			<TestCaseForm
				bind:this={form}
				{projectId}
				{datasetId}
				testCase={target.testCase}
				onSaved={saved}
				onCancel={requestClose}
				{onMissing}
			/>
		{/if}
	{/snippet}
</FormDialog>
