<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { getTestCase } from '$lib/services/datasets';
	import { addTestCase, editTestCase } from '$lib/state/datasets.svelte';
	import type { TestCase, TestCaseSummary } from '$lib/types/database';
	import { formatErrorForUi, type ApiClientError, type ApiResult } from '$lib/utils/apiClient';
	import {
		getErrorField,
		isOutOfDate,
		parseNewTestCase,
		parseTestCaseEdit,
		TEST_CASE_CHANGED,
		type TestCaseErrors
	} from '$lib/utils/dataset';
	import { NEW_INPUTS, readDraft, toDraft } from '$lib/utils/testCaseDraft';
	import { haveInputsChanged, tidyInputs } from '$lib/utils/testCaseInputs';
	import TestCaseFields from './TestCaseFields.svelte';
	import TestCaseInputFields from './TestCaseInputFields.svelte';

	interface Props {
		projectId: string;
		datasetId: string;
		// Null adds a new one.
		testCase: TestCaseSummary | null;
		onSaved: () => void;
		onCancel: () => void;
		// The test case or its dataset was deleted elsewhere.
		onMissing: () => void;
	}

	let { projectId, datasetId, testCase, onSaved, onCancel, onMissing }: Props = $props();

	let formElement = $state<HTMLFormElement>();
	let saved = $state.raw<TestCase | null>(null);
	let hasLoadFailed = $state(false);
	let name = $state('');
	let note = $state('');
	let draft = $state.raw(toDraft(NEW_INPUTS));
	let errors = $state.raw<TestCaseErrors>({});
	let failure = $state<string | null>(null);
	let saving = $state(false);
	let isReady = $derived(testCase === null || saved !== null);

	async function load(id: string) {
		hasLoadFailed = false;
		const result = await getTestCase(id);
		if (!result.ok) {
			hasLoadFailed = true;
			return;
		}
		name = result.data.name;
		note = result.data.note;
		draft = toDraft(result.data);
		saved = result.data;
	}

	// The dialog removes this form when it closes, so each opening loads the current version.
	onMount(() => {
		if (testCase) load(testCase.id);
	});

	function haveDraftInputsChanged(): boolean {
		return haveInputsChanged(readDraft(draft), tidyInputs(saved ?? NEW_INPUTS));
	}

	export function hasUnsavedChanges(): boolean {
		if (!isReady) return false;
		return name !== (saved?.name ?? '') || note !== (saved?.note ?? '') || haveDraftInputsChanged();
	}

	export function isSaving(): boolean {
		return saving;
	}

	// The field can be scrolled out of view.
	async function showErrors(next: TestCaseErrors) {
		errors = next;
		await tick();
		// A group can't have aria-invalid, so the values are marked with data-invalid.
		const invalidField = '[aria-invalid="true"], [data-invalid="true"]';
		formElement?.querySelector<HTMLElement>(invalidField)?.focus();
	}

	function showFailure(error: ApiClientError) {
		const field = getErrorField(error.details);
		if (field) {
			showErrors({ [field]: error.message });
			return;
		}
		if (isOutOfDate(error.details)) {
			failure = `${TEST_CASE_CHANGED} Copy your changes, then close this and open it again.`;
			return;
		}
		if (error.status === 404) onMissing();
		const isRefusal = error.status === 400 || error.status === 404;
		failure = isRefusal ? error.message : formatErrorForUi(error);
	}

	async function finish(request: Promise<ApiResult<unknown>>) {
		saving = true;
		const result = await request;
		saving = false;
		if (result.ok) onSaved();
		else showFailure(result.error);
	}

	function saveNew() {
		const parsed = parseNewTestCase({ name, note, inputs: readDraft(draft) });
		if (parsed.ok) finish(addTestCase({ projectId, datasetId, values: parsed.values }));
		else showErrors(parsed.errors);
	}

	// Unchanged inputs are left out, because a long one copied from a chat would be refused.
	function saveEdit(target: TestCaseSummary, version: TestCase) {
		const parsed = parseTestCaseEdit({
			name,
			note,
			updatedAt: new Date(version.updatedAt).toISOString(),
			inputs: haveDraftInputsChanged() ? readDraft(draft) : undefined
		});
		if (parsed.ok) finish(editTestCase(target, parsed.edit));
		else showErrors(parsed.errors);
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !isReady) return;
		failure = null;
		errors = {};
		if (testCase && saved) saveEdit(testCase, saved);
		else saveNew();
	}
</script>

<form
	bind:this={formElement}
	onsubmit={submit}
	novalidate
	class="flex min-h-0 flex-1 flex-col text-sm"
>
	<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
		{#if isReady}
			<TestCaseFields bind:name bind:note {errors} {saving} />
			<TestCaseInputFields bind:draft {errors} {saving} />
		{:else if hasLoadFailed}
			<div
				role="alert"
				class="flex items-center justify-between gap-3 rounded-lg bg-danger-surface px-3 py-2 text-danger-fg"
			>
				Couldn't load this test case.
				<Button
					variant="secondary"
					size="sm"
					type="button"
					onclick={() => testCase && load(testCase.id)}
				>
					Try again
				</Button>
			</div>
		{:else}
			<p role="status" class="text-fg-muted">Loading test case...</p>
		{/if}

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
		<Button type="submit" disabled={saving || !isReady} class="h-9">Save</Button>
	</div>
</form>
