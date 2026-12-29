<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { tick } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import SearchPicker from '$lib/components/ui/SearchPicker.svelte';
	import { listTestCases } from '$lib/services/datasets';
	import {
		getDatasets,
		getDatasetsStatus,
		loadDatasets,
		saveTestCase
	} from '$lib/state/datasets.svelte';
	import type { SavedTestCase, TestCaseSummary } from '$lib/types/database';
	import { formatErrorForUi, type ApiClientError } from '$lib/utils/apiClient';
	import {
		getErrorField,
		getVariablesHint,
		parseTestCaseRequest,
		type TestCaseErrors,
		type TestCaseSource
	} from '$lib/utils/dataset';
	import TestCaseFields from './TestCaseFields.svelte';

	interface Props {
		projectId: string;
		source: TestCaseSource;
		onSaved: (saved: SavedTestCase) => void;
		onCancel: () => void;
	}

	let { projectId, source, onSaved, onCancel }: Props = $props();

	const NEW = 'new';
	const id = $props.id();

	let formElement = $state<HTMLFormElement>();
	let newNameInput = $state<HTMLInputElement>();
	let name = $state('');
	let note = $state('');
	let newDatasetName = $state('');
	let errors = $state.raw<TestCaseErrors>({});
	let failure = $state<string | null>(null);
	let saving = $state(false);

	// Undefined until the user chooses. Null once their dataset turns out to be gone, so that nothing
	// is saved to another one by mistake.
	let choice = $state<string | null | undefined>();
	let status = $derived(getDatasetsStatus());
	let datasets = $derived(getDatasets());
	let selectedId = $derived.by(() => {
		if (datasets.length === 0) return NEW;
		return choice === undefined ? datasets[0].id : choice;
	});
	let isNew = $derived(status === 'ready' && selectedId === NEW);
	let datasetLabel = $derived.by(() => {
		if (status === 'loading') return 'Loading datasets...';
		if (isNew) return 'New dataset';
		return datasets.find((dataset) => dataset.id === selectedId)?.name ?? 'Choose a dataset';
	});

	let hintDatasetId = $derived(status === 'ready' && selectedId !== NEW ? selectedId : null);
	let loaded = $state.raw<{ datasetId: string; testCases: TestCaseSummary[] } | null>(null);
	let hint = $derived(
		loaded && loaded.datasetId === hintDatasetId
			? getVariablesHint(loaded.testCases, source.variableNames)
			: null
	);

	$effect(() => {
		const datasetId = hintDatasetId;
		if (!datasetId) return;
		let isCurrent = true;
		// Without an answer there is no hint. It never blocks saving.
		listTestCases(datasetId).then((result) => {
			if (isCurrent && result.ok) loaded = { datasetId, testCases: result.data };
		});
		return () => {
			isCurrent = false;
		};
	});

	export function hasUnsavedChanges(): boolean {
		return name !== '' || note !== '' || newDatasetName !== '';
	}

	export function isSaving(): boolean {
		return saving;
	}

	function chooseDataset(next: string) {
		choice = next;
		errors = { ...errors, dataset: undefined };
		// Waits a frame, because the closing list takes focus back.
		if (next === NEW) requestAnimationFrame(() => newNameInput?.focus());
	}

	function getDatasetInput(): { id: string } | { name: string } | null {
		if (selectedId === NEW) return { name: newDatasetName };
		return selectedId === null ? null : { id: selectedId };
	}

	// The field can be scrolled out of view.
	async function showErrors(next: TestCaseErrors) {
		errors = next;
		await tick();
		// A button can't have aria-invalid, so the dataset picker is marked with data-invalid.
		const invalidField = '[aria-invalid="true"], [data-invalid="true"]';
		formElement?.querySelector<HTMLElement>(invalidField)?.focus();
	}

	function showFailure(error: ApiClientError) {
		const field = getErrorField(error.details);
		if (field) {
			if (field === 'dataset' && error.status === 404) choice = null;
			// The list reloads, and must not preselect a dataset the user didn't choose.
			if (field === 'dataset' && error.status === 409) choice = NEW;
			showErrors({ [field]: error.message });
			return;
		}
		const isRefusal = error.status === 400 || error.status === 404;
		failure = isRefusal ? error.message : formatErrorForUi(error);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving || status !== 'ready') return;
		failure = null;
		errors = {};
		const { messageId, modelId } = source;
		const dataset = getDatasetInput();
		const parsed = parseTestCaseRequest({ name, note, messageId, modelId, dataset });
		if (!parsed.ok) {
			showErrors(parsed.errors);
			return;
		}

		saving = true;
		const result = await saveTestCase({ projectId, request: parsed.request });
		saving = false;
		if (result.ok) onSaved(result.data);
		else showFailure(result.error);
	}
</script>

{#snippet datasetError()}
	{#if errors.dataset}
		<p id="{id}-dataset-error" role="alert" class="text-[13px] text-danger-fg">{errors.dataset}</p>
	{/if}
{/snippet}

{#snippet picker()}
	<span class="text-[13px] text-fg-muted">Dataset</span>
	<SearchPicker
		groups={[{ label: '', options: datasets.map((d) => ({ value: d.id, label: d.name })) }]}
		value={selectedId ?? ''}
		onSelect={chooseDataset}
		placeholder="Search datasets..."
		emptyText="No datasets found"
		matchWidth
		pinned={{ value: NEW, label: 'New dataset' }}
	>
		{#snippet trigger({ props })}
			<button
				{...props}
				type="button"
				disabled={saving || status === 'loading'}
				title={datasetLabel}
				data-invalid={!isNew && errors.dataset !== undefined}
				aria-describedby="{id}-hint {!isNew && errors.dataset ? `${id}-dataset-error` : ''}"
				class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-line bg-raised px-3 text-left text-sm text-fg transition-colors outline-none hover:bg-hover focus-visible:border-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
			>
				<span class="sr-only">Dataset:</span>
				<span class="min-w-0 flex-1 truncate">{datasetLabel}</span>
				<ChevronDown class="h-4 w-4 shrink-0 text-fg-muted" />
			</button>
		{/snippet}
	</SearchPicker>
	{#if !isNew}{@render datasetError()}{/if}
	<p id="{id}-hint" role="status" class="text-[13px] text-warning-fg empty:hidden">{hint ?? ''}</p>
{/snippet}

{#snippet newDatasetField()}
	<label
		for="{id}-new-dataset"
		class={datasets.length > 0 ? 'sr-only' : 'text-[13px] text-fg-muted'}
	>
		{datasets.length > 0 ? 'New dataset name' : 'New dataset'}
	</label>
	<Input
		id="{id}-new-dataset"
		bind:value={newDatasetName}
		placeholder="Dataset name"
		autocomplete="off"
		readonly={saving}
		class="read-only:bg-canvas"
		aria-invalid={errors.dataset !== undefined}
		aria-describedby={errors.dataset ? `${id}-dataset-error` : undefined}
		{@attach (input: HTMLInputElement) => {
			newNameInput = input;
		}}
	/>
	{@render datasetError()}
{/snippet}

<form
	bind:this={formElement}
	onsubmit={submit}
	novalidate
	class="flex min-h-0 flex-1 flex-col text-sm"
>
	<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
		<TestCaseFields bind:name bind:note {errors} {saving}>
			<div class="flex flex-col gap-1.5">
				{#if status === 'failed'}
					<span class="text-[13px] text-fg-muted">Dataset</span>
					<div
						role="alert"
						class="flex items-center justify-between gap-3 rounded-lg bg-danger-surface px-3 py-2 text-danger-fg"
					>
						Couldn't load datasets.
						<Button
							variant="secondary"
							size="sm"
							type="button"
							onclick={() => loadDatasets(projectId)}
						>
							Try again
						</Button>
					</div>
				{:else}
					{#if status === 'loading' || datasets.length > 0}{@render picker()}{/if}
					{#if isNew}{@render newDatasetField()}{/if}
				{/if}
			</div>

			{#if source.variableNames.length > 0}
				<div>
					<p class="mb-1.5 text-[13px] text-fg-muted">Variables</p>
					<div class="flex flex-wrap gap-1.5">
						{#each source.variableNames as variable (variable)}
							<code class="rounded bg-raised px-1.5 font-mono text-xs wrap-anywhere text-fg"
								>{variable}</code
							>
						{/each}
					</div>
				</div>
			{:else}
				<p class="text-[13px] text-fg-muted">Saved as plain text, exactly as it was sent.</p>
			{/if}
		</TestCaseFields>

		<div>
			<p class="wrap-anywhere text-fg">
				<span class="text-fg-muted">Reply from:</span>
				{source.modelName}
			</p>
			<p class="mt-1.5 text-[13px] text-fg-muted">
				Keeps a copy of the values, prompt and reply, even if you delete the chat.
			</p>
		</div>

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
		<Button type="submit" disabled={saving || status !== 'ready'} class="h-9">Save</Button>
	</div>
</form>
