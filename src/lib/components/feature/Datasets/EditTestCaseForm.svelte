<script lang="ts">
	import { tick } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { editTestCase } from '$lib/state/datasets.svelte';
	import type { TestCaseSummary } from '$lib/types/database';
	import { formatErrorForUi, type ApiClientError } from '$lib/utils/apiClient';
	import { getErrorField, parseTestCaseDetails, type TestCaseErrors } from '$lib/utils/dataset';
	import TestCaseFields from './TestCaseFields.svelte';

	interface Props {
		testCase: TestCaseSummary;
		onSaved: () => void;
		onCancel: () => void;
		// The test case was deleted elsewhere.
		onMissing: () => void;
	}

	let { testCase, onSaved, onCancel, onMissing }: Props = $props();

	let formElement = $state<HTMLFormElement>();
	// The dialog removes this form when it closes, so each opening starts from the test case.
	// svelte-ignore state_referenced_locally
	let name = $state(testCase.name);
	// svelte-ignore state_referenced_locally
	let note = $state(testCase.note);
	let errors = $state.raw<TestCaseErrors>({});
	let failure = $state<string | null>(null);
	let saving = $state(false);

	export function hasUnsavedChanges(): boolean {
		return name !== testCase.name || note !== testCase.note;
	}

	export function isSaving(): boolean {
		return saving;
	}

	// The field can be scrolled out of view.
	async function showErrors(next: TestCaseErrors) {
		errors = next;
		await tick();
		formElement?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}

	function showFailure(error: ApiClientError) {
		const field = getErrorField(error.details);
		if (field) {
			showErrors({ [field]: error.message });
			return;
		}
		if (error.status === 404) onMissing();
		const isRefusal = error.status === 400 || error.status === 404;
		failure = isRefusal ? error.message : formatErrorForUi(error);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		failure = null;
		errors = {};
		const parsed = parseTestCaseDetails({ name, note });
		if (!parsed.ok) {
			showErrors(parsed.errors);
			return;
		}

		saving = true;
		const result = await editTestCase(testCase, parsed.values);
		saving = false;
		if (result.ok) onSaved();
		else showFailure(result.error);
	}
</script>

<form
	bind:this={formElement}
	onsubmit={submit}
	novalidate
	class="flex min-h-0 flex-1 flex-col text-sm"
>
	<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
		<TestCaseFields bind:name bind:note {errors} {saving} />

		{#if failure}
			<p
				role="alert"
				class="rounded-lg bg-danger-surface px-3 py-2 text-danger-fg"
				{@attach (node) => node.scrollIntoView({ block: 'nearest' })}
			>
				{failure}
			</p>
		{/if}
	</div>
	<div class="flex justify-end gap-2 border-t border-line-subtle px-5 py-3">
		<Button variant="secondary" type="button" onclick={onCancel} disabled={saving} class="h-9">
			Cancel
		</Button>
		<Button type="submit" disabled={saving} class="h-9">Save</Button>
	</div>
</form>
