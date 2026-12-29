<script lang="ts">
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import { getRuns, getRunsStatus, loadRuns, removeRun, watchRuns } from '$lib/state/runs.svelte';
	import type { Project, RunSummary } from '$lib/types/database';
	import { formatErrorForUi } from '$lib/utils/apiClient';
	import { countResults, formatStart, getRunDeleteMessage } from '$lib/utils/run';
	import StatusLabel from './StatusLabel.svelte';

	const HEADING =
		'sticky top-0 z-10 bg-canvas px-3 pt-6 pb-2 font-normal shadow-[inset_0_-1px_0_var(--color-line-subtle)]';
	const WIDE = 'hidden xl:table-cell';
	const FACT = 'block text-[13px] wrap-anywhere text-fg-muted xl:hidden';

	let { project }: { project: Project } = $props();

	let runs = $derived(getRuns());
	let status = $derived(getRunsStatus());
	let hasActiveRun = $derived(runs.some((run) => run.status === 'running'));
	let deleting = $state.raw<RunSummary | null>(null);
	let deleteError = $state<string | null>(null);
	let isDeleteRunning = $state(false);
	let mainElement = $state<HTMLElement>();
	// Set when the button that opened the question is gone, because its run is.
	let returnFocusTo = $state<HTMLElement>();

	// Runs start and end while other pages are open. A list that is still loading is new enough.
	onMount(() => {
		if (status !== 'loading') loadRuns(project.id);
	});

	$effect(() => {
		if (hasActiveRun) return watchRuns(project.id);
	});

	function askToDelete(run: RunSummary) {
		deleteError = null;
		returnFocusTo = undefined;
		deleting = run;
	}

	async function confirmDelete() {
		if (!deleting || isDeleteRunning) return;
		isDeleteRunning = true;
		const result = await removeRun(deleting);
		isDeleteRunning = false;
		if (!result.ok) {
			deleteError = formatErrorForUi(result.error);
			return;
		}
		returnFocusTo = mainElement;
		deleting = null;
		showToast('Run deleted', 'success');
	}
</script>

<main
	bind:this={mainElement}
	tabindex="-1"
	class="flex h-full min-w-0 flex-1 flex-col bg-canvas focus:outline-none"
>
	<PageHeader projectName={project.name} title="Runs" />

	<div class="min-h-0 flex-1 overflow-y-auto px-1 pb-4 md:px-4">
		{#if status === 'failed'}
			<div role="alert" class="flex items-center gap-3 px-3 pt-6 text-sm text-danger-fg">
				Couldn't load runs.
				<Button variant="secondary" size="sm" onclick={() => loadRuns(project.id)}>
					Try again
				</Button>
			</div>
		{:else if runs.length > 0}
			<table class="w-full table-fixed text-left text-sm">
				<thead class="text-[13px] text-fg-muted">
					<tr>
						<th class={HEADING}>Prompt</th>
						<th class="{HEADING} {WIDE} w-[14%]">Dataset</th>
						<th class="{HEADING} {WIDE} w-[14%]">Model</th>
						<th class="{HEADING} {WIDE} w-49">Status</th>
						<th class="{HEADING} {WIDE} w-22 text-right">Results</th>
						<th class="{HEADING} {WIDE} w-42 pl-6">Started</th>
						<th class="{HEADING} w-17"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody>
					{#each runs as run (run.id)}
						{@const { promptName, datasetName, modelName } = run}
						{@const start = formatStart(run.startedAt)}
						{@const count = countResults(run)}
						<tr class="group relative border-b border-line-subtle hover:bg-surface">
							<td class="px-3 py-2">
								<a
									href={resolve('/projects/[projectId]/runs/[runId]', {
										projectId: project.id,
										runId: run.id
									})}
									title={promptName}
									class="block truncate font-medium text-fg underline-offset-3 group-hover:underline after:absolute after:inset-0"
								>
									{promptName}
								</a>
								<span class={FACT}>{datasetName} · {modelName}</span>
								<span class={FACT}>{start} · {count} {count === '1' ? 'result' : 'results'}</span>
								<span class={FACT}><StatusLabel status={run.status} errors={run.errors} /></span>
							</td>
							<td class="{WIDE} truncate px-3 py-2 text-fg-muted" title={datasetName}>
								{datasetName}
							</td>
							<td class="{WIDE} truncate px-3 py-2 text-fg-muted" title={modelName}>
								{modelName}
							</td>
							<td class="{WIDE} px-3 py-2">
								<StatusLabel status={run.status} errors={run.errors} />
							</td>
							<td class="{WIDE} px-3 py-2 text-right text-fg-muted tabular-nums">{count}</td>
							<td class="{WIDE} py-2 pr-3 pl-6 text-fg-muted">{start}</td>
							<td class="px-3 py-2">
								{#if run.status !== 'running'}
									<!-- Above the name's link, which covers the row. -->
									<IconButton
										size="sm"
										class="relative z-1 ml-auto h-11 w-11 md:h-8 md:w-8"
										onclick={() => askToDelete(run)}
										title="Delete run: {promptName}, {start}"
										aria-label="Delete run: {promptName}, {start}"
									>
										<Trash2 class="h-4 w-4" />
									</IconButton>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else if status === 'loading'}
			<p role="status" class="px-3 pt-6 text-sm text-fg-muted">Loading runs...</p>
		{:else}
			<div class="flex flex-col items-center gap-1.5 pt-[20dvh] text-center text-sm">
				<h2 class="font-semibold text-fg">No runs</h2>
				<p class="text-fg-muted">
					Open a dataset and select Run to try a prompt on its test cases.
				</p>
				<a
					href={resolve('/projects/[projectId]/datasets', { projectId: project.id })}
					class="font-medium text-accent-fg hover:underline"
				>
					Go to Datasets
				</a>
			</div>
		{/if}
	</div>
</main>

<ConfirmDialog
	open={deleting !== null}
	title="Delete run"
	message={deleting ? getRunDeleteMessage(deleting) : ''}
	error={deleteError}
	busy={isDeleteRunning}
	{returnFocusTo}
	onconfirm={confirmDelete}
	oncancel={() => (deleting = null)}
/>
