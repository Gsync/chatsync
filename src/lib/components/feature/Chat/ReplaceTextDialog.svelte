<script lang="ts">
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import { answerQuestion, getQuestion } from '$lib/state/chatSetup.svelte';

	let question = $derived(getQuestion());
	// Read as the dialog closes, when the question is already gone.
	let returnFocusTo = $state<HTMLElement>();

	function answer(isConfirmed: boolean) {
		returnFocusTo = isConfirmed ? question?.focusOnConfirm : question?.focusOnCancel;
		answerQuestion(isConfirmed);
	}
</script>

<ConfirmDialog
	open={question !== null}
	title={question?.title}
	confirmLabel={question?.confirmLabel}
	confirmVariant="primary"
	{returnFocusTo}
	onconfirm={() => answer(true)}
	oncancel={() => answer(false)}
/>
