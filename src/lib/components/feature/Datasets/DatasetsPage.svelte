<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import NameForm from '$lib/components/feature/Sidebar/NameForm.svelte';
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import {
		createDataset,
		getDatasets,
		getDatasetsStatus,
		loadDatasets,
		removeDataset,
		renameDataset
	} from '$lib/state/datasets.svelte';
	import type { DatasetSummary, Project } from '$lib/types/database';
	import { formatErrorForUi, type ApiClientError } from '$lib/utils/apiClient';
	import { countTestCases, getDatasetDeleteMessage, parseDatasetName } from '$lib/utils/dataset';
	import { formatDay } from '$lib/utils/formatDay';

	const HEADING =
		'sticky top-0 z-10 bg-canvas px-3 pt-6 pb-2 font-normal shadow-[inset_0_-1px_0_var(--color-line-subtle)]';
	// Above the name's link, which covers the row.
	const ROW_BUTTON = 'relative z-1 h-11 w-11 md:h-8 md:w-8';

	let { project }: { project: Project } = $props();

	let datasets = $derived(getDatasets());
	let status = $derived(getDatasetsStatus());
	let isCreateOpen = $state(false);
	let createError = $state<string | null>(null);
	let isCreateRunning = $state(false);
	let renaming = $state.raw<DatasetSummary | null>(null);
	let renameError = $state<string | null>(null);
	let isRenameRunning = $state(false);
	let deleting = $state.raw<DatasetSummary | null>(null);
	let deleteError = $state<string | null>(null);
	let isDeleteRunning = $state(false);
	let mainElement = $state<HTMLElement>();
	// Set when the button that opened a dialog is gone, because its dataset is.
	let returnFocusTo = $state<HTMLElement>();

	// Another tab may have added test cases, and the delete question counts them. A list that is still
	// loading is new enough.
	onMount(() => {
		if (status !== 'loading') loadDatasets(project.id);
	});

	function askToCreate() {
		createError = null;
		isCreateOpen = true;
	}

	function closeCreate() {
		if (!isCreateRunning) isCreateOpen = false;
	}

	function askToRename(dataset: DatasetSummary) {
		renameError = null;
		returnFocusTo = undefined;
		renaming = dataset;
	}

	function closeRename() {
		if (!isRenameRunning) renaming = null;
	}

	// These messages are written for the user, so they are shown without a request ID.
	function describe(failure: ApiClientError): string {
		const isExpected = [400, 404, 409].some((status) => failure.status === status);
		return isExpected ? failure.message : formatErrorForUi(failure);
	}

	async function create(name: string) {
		if (isCreateRunning) return;
		const parsed = parseDatasetName(name);
		if (!parsed.ok) {
			createError = parsed.message;
			return;
		}
		isCreateRunning = true;
		const result = await createDataset(project.id, parsed.name);
		isCreateRunning = false;
		if (!result.ok) {
			createError = describe(result.error);
			return;
		}
		isCreateOpen = false;
		const { projectId, id: datasetId } = result.data;
		await goto(resolve('/projects/[projectId]/datasets/[datasetId]', { projectId, datasetId }));
	}

	async function rename(name: string) {
		if (!renaming || isRenameRunning) return;
		const parsed = parseDatasetName(name);
		if (!parsed.ok) {
			renameError = parsed.message;
			return;
		}
		isRenameRunning = true;
		const result = await renameDataset(renaming, parsed.name);
		isRenameRunning = false;
		if (!result.ok) {
			renameError = describe(result.error);
			if (result.error.status === 404) returnFocusTo = mainElement;
			return;
		}
		renaming = null;
		showToast('Dataset renamed', 'success');
	}

	function askToDelete(dataset: DatasetSummary) {
		deleteError = null;
		returnFocusTo = undefined;
		deleting = dataset;
	}

	async function confirmDelete() {
		if (!deleting || isDeleteRunning) return;
		isDeleteRunning = true;
		const result = await removeDataset(deleting);
		isDeleteRunning = false;
		if (!result.ok) {
			deleteError = formatErrorForUi(result.error);
			return;
		}
		returnFocusTo = mainElement;
		deleting = null;
		showToast('Dataset deleted', 'success');
	}
</script>

<main
	bind:this={mainElement}
	tabindex="-1"
	class="flex h-full min-w-0 flex-1 flex-col bg-canvas focus:outline-none"
>
	<PageHeader projectName={project.name} title="Datasets">
		<Button class="flex h-11 items-center gap-2 md:h-10" onclick={askToCreate}>
			<Plus class="h-4 w-4" aria-hidden="true" />
			Create Dataset
		</Button>
	</PageHeader>

	<div class="min-h-0 flex-1 overflow-y-auto px-1 pb-4 md:px-4">
		{#if status === 'failed'}
			<div role="alert" class="flex items-center gap-3 px-3 pt-6 text-sm text-danger-fg">
				Couldn't load datasets.
				<Button variant="secondary" size="sm" onclick={() => loadDatasets(project.id)}>
					Try again
				</Button>
			</div>
		{:else if datasets.length > 0}
			<table class="w-full table-fixed text-left text-sm">
				<thead class="text-[13px] text-fg-muted">
					<tr>
						<th class={HEADING}>Name</th>
						<th class="{HEADING} hidden w-28 text-right md:table-cell">Test cases</th>
						<th class="{HEADING} hidden w-40 pl-8 md:table-cell">Updated</th>
						<th class="{HEADING} w-28 md:w-25"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody>
					{#each datasets as dataset (dataset.id)}
						<tr class="group relative border-b border-line-subtle hover:bg-surface">
							<td class="px-3 py-2">
								<a
									href={resolve('/projects/[projectId]/datasets/[datasetId]', {
										projectId: project.id,
										datasetId: dataset.id
									})}
									title={dataset.name}
									class="block truncate font-medium text-fg underline-offset-3 group-hover:underline after:absolute after:inset-0"
								>
									{dataset.name}
								</a>
								<span class="block text-[13px] text-fg-muted md:hidden">
									{countTestCases(dataset.testCaseCount)} · {formatDay(dataset.updatedAt)}
								</span>
							</td>
							<td class="hidden px-3 py-2 text-right text-fg-muted tabular-nums md:table-cell">
								{dataset.testCaseCount}
							</td>
							<td class="hidden py-2 pr-3 pl-8 text-fg-muted md:table-cell">
								{formatDay(dataset.updatedAt)}
							</td>
							<td class="px-3 py-2">
								<div class="flex justify-end gap-1">
									<IconButton
										size="sm"
										class={ROW_BUTTON}
										onclick={() => askToRename(dataset)}
										title="Rename {dataset.name}"
										aria-label="Rename {dataset.name}"
									>
										<Pencil class="h-4 w-4" />
									</IconButton>
									<IconButton
										size="sm"
										class={ROW_BUTTON}
										onclick={() => askToDelete(dataset)}
										title="Delete {dataset.name}"
										aria-label="Delete {dataset.name}"
									>
										<Trash2 class="h-4 w-4" />
									</IconButton>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else if status === 'loading'}
			<p role="status" class="px-3 pt-6 text-sm text-fg-muted">Loading datasets...</p>
		{:else}
			<div class="flex flex-col items-center gap-1.5 pt-[20dvh] text-center text-sm">
				<h2 class="font-semibold text-fg">No datasets</h2>
				<p class="text-fg-muted">
					Create a dataset and add test cases, or save a message from the Playground.
				</p>
				<Button variant="secondary" class="mt-3 h-11 md:h-9" onclick={askToCreate}>
					Create Dataset
				</Button>
			</div>
		{/if}
	</div>
</main>

<Modal open={isCreateOpen} title="Create dataset" size="sm" onClose={closeCreate}>
	<NameForm
		initialName=""
		submitLabel="Create"
		error={createError}
		saving={isCreateRunning}
		onSubmit={create}
		onCancel={closeCreate}
	/>
</Modal>

<Modal
	open={renaming !== null}
	title="Rename dataset"
	size="sm"
	onClose={closeRename}
	{returnFocusTo}
>
	<NameForm
		initialName={renaming?.name ?? ''}
		submitLabel="Rename"
		error={renameError}
		saving={isRenameRunning}
		onSubmit={rename}
		onCancel={closeRename}
	/>
</Modal>

<ConfirmDialog
	open={deleting !== null}
	title="Delete dataset"
	message={deleting ? getDatasetDeleteMessage(deleting) : ''}
	error={deleteError}
	busy={isDeleteRunning}
	{returnFocusTo}
	onconfirm={confirmDelete}
	oncancel={() => (deleting = null)}
/>
