<script lang="ts">
	import { showToast } from '$lib/components/ui/toast';
	import type { TestCaseSummary } from '$lib/types/database';
	import EditTestCaseForm from './EditTestCaseForm.svelte';
	import FormDialog from './FormDialog.svelte';

	interface Props {
		testCase: TestCaseSummary | null;
		returnFocusTo?: HTMLElement;
		onClose: () => void;
		onMissing: () => void;
	}

	let { testCase, returnFocusTo, onClose, onMissing }: Props = $props();

	let form = $state<EditTestCaseForm>();

	function saved() {
		showToast('Test case updated', 'success');
		onClose();
	}
</script>

<FormDialog
	open={testCase !== null}
	title="Edit test case"
	{form}
	{onClose}
	{returnFocusTo}
>
	{#snippet children(requestClose)}
		{#if testCase}
			<EditTestCaseForm
				bind:this={form}
				{testCase}
				onSaved={saved}
				onCancel={requestClose}
				{onMissing}
			/>
		{/if}
	{/snippet}
</FormDialog>
