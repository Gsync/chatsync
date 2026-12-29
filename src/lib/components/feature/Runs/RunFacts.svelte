<script lang="ts">
	import { resolve } from '$app/paths';
	import { getDatasets } from '$lib/state/datasets.svelte';
	import type { RunDetails } from '$lib/types/database';
	import { PROVIDER_DISPLAY_NAMES, type ProviderType } from '$lib/types/models';
	import { formatStart } from '$lib/utils/run';
	import StatusLabel from './StatusLabel.svelte';

	let { run }: { run: RunDetails } = $props();

	const LABEL = 'text-[13px] text-fg-muted';

	// The dataset can be deleted, and its name in the run can be an old one.
	let hasDataset = $derived(getDatasets().some(({ id }) => id === run.datasetId));
	let provider = $derived(PROVIDER_DISPLAY_NAMES[run.provider as ProviderType] ?? run.provider);
</script>

<div
	class="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line-subtle px-4 py-3.5 text-sm text-fg md:px-7"
>
	<div class="flex w-full flex-col gap-2 md:w-65">
		<div class="flex justify-between gap-3 font-medium">
			<StatusLabel status={run.status} errors={run.errors} />
			<span>{run.finished} of {run.total}</span>
		</div>
		<div
			role="progressbar"
			aria-label="Test cases tried"
			aria-valuemin="0"
			aria-valuemax={run.total}
			aria-valuenow={run.finished}
			class="h-1 overflow-hidden rounded-full bg-raised"
		>
			<div
				class="h-full rounded-full transition-[width] {run.status === 'running'
					? 'bg-accent'
					: 'bg-fg-subtle'}"
				style:width="{(run.finished / run.total) * 100}%"
			></div>
		</div>
	</div>
	<dl
		class="grid w-full min-w-0 grid-cols-2 gap-x-4 gap-y-2.5 md:flex md:w-auto md:flex-wrap md:gap-x-8"
	>
		<div class="min-w-0">
			<dt class={LABEL}>Dataset</dt>
			<dd class="wrap-anywhere">
				{#if hasDataset}
					<a
						href={resolve('/projects/[projectId]/datasets/[datasetId]', {
							projectId: run.projectId,
							datasetId: run.datasetId
						})}
						class="text-accent-fg hover:underline">{run.datasetName}</a
					>
				{:else}
					{run.datasetName}
				{/if}
			</dd>
		</div>
		<div class="min-w-0">
			<dt class={LABEL}>Model</dt>
			<dd class="wrap-anywhere">
				{run.modelName} <span class="text-fg-muted">({provider})</span>
			</dd>
		</div>
		<div>
			<dt class={LABEL}>Temperature</dt>
			<dd>{run.temperature ?? 'Model default'}</dd>
		</div>
		<div>
			<dt class={LABEL}>Started</dt>
			<dd>{formatStart(run.startedAt)}</dd>
		</div>
	</dl>
</div>
