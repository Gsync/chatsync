<script lang="ts">
	import Markdown from 'svelte-exmarkdown';
	import InfoTooltip from '$lib/components/ui/InfoTooltip.svelte';
	import type { CriterionRow, EvaluationView } from '$lib/utils/evaluationView';

	let { view, showNotes }: { view: EvaluationView; showNotes: boolean } = $props();

	const CELL = 'border-t border-line-subtle px-5 py-4 align-top font-normal';
	const ROW_HEADER = 'border-t border-line-subtle py-4 pr-5 align-top font-medium text-fg';
	const SECTION_HEADER = 'pt-8 pb-3 text-base font-semibold text-fg';
</script>

{#snippet notes(text: string)}
	{#if showNotes && text}
		<div class="mt-2 text-pretty text-fg-muted"><Markdown md={text} /></div>
	{/if}
{/snippet}

{#snippet criterionHeader(row: CriterionRow)}
	<th scope="row" class={ROW_HEADER}>
		{row.criterion}
		{#if row.weight}
			<span class="font-normal text-fg-muted">{row.weight}x</span>
		{/if}
	</th>
{/snippet}

{#snippet differenceRow(row: CriterionRow, isLast: boolean)}
	<tr>
		{@render criterionHeader(row)}
		{#each view.columns as column, i (column.id)}
			{@const entry = row.entries[i]}
			<td
				class="{CELL} {column.rank === 1 ? 'bg-accent-fg/10' : ''} {isLast ? 'rounded-b-xl' : ''}"
			>
				{#if entry}
					<strong class="text-lg font-bold tabular-nums {entry.isBest ? 'text-accent-fg' : ''}">
						{entry.score}<span class="sr-only"> out of 5</span>
					</strong>
					{#if entry.behind > 0}
						<span class="text-fg-muted">{entry.behind} behind</span>
					{/if}
					{@render notes(entry.justification)}
				{:else}
					<span class="text-fg-muted">Not scored</span>
				{/if}
			</td>
		{/each}
	</tr>
{/snippet}

<div class="overflow-x-auto">
	<table
		class="w-full min-w-[calc(7rem+var(--columns)*14rem)] table-fixed border-separate border-spacing-0 text-left text-sm text-fg"
		style:--columns={view.columns.length}
	>
		<thead>
			<tr>
				<th scope="col" class="w-[16%] py-4 pr-5 align-top font-normal text-fg-muted">Overall</th>
				{#each view.columns as column (column.id)}
					<th
						scope="col"
						class="px-5 py-4 align-top font-normal {column.rank === 1
							? 'rounded-t-xl bg-accent-fg/10'
							: ''} {view.differences.length === 0 ? 'rounded-b-xl' : ''}"
					>
						<div class="flex items-center gap-1">
							<span class="min-w-0 truncate text-[15px] font-semibold" title={column.name}>
								{column.name}
							</span>
							{#if column.summary}
								<InfoTooltip label="Judge's summary of {column.name}">
									<Markdown md={column.summary} />
								</InfoTooltip>
							{/if}
						</div>
						<div
							class="mt-1 text-[28px] leading-tight font-semibold tabular-nums {column.rank === 1
								? 'text-accent-fg'
								: 'text-fg'}"
						>
							{column.overall}<span class="sr-only"> out of 5</span>
						</div>
						<div class="mt-1 {column.rank === 1 ? 'text-accent-fg' : 'text-fg-muted'}">
							{column.rankLabel}{#if column.isSelfEvaluated}{column.rankLabel ? ', ' : ''}<span
									class="text-warning-fg">self-judged</span
								>{/if}
						</div>
						{#if column.cappedBy}
							<div class="mt-1 text-fg-muted">Capped by {column.cappedBy}</div>
						{/if}
					</th>
				{/each}
			</tr>
		</thead>

		<tbody>
			{#each view.differences as row, i (row.criterion)}
				{@render differenceRow(row, i === view.differences.length - 1)}
			{/each}
		</tbody>

		{#if view.ties.length > 0}
			<tbody>
				<tr>
					<th scope="rowgroup" colspan={view.columns.length + 1} class={SECTION_HEADER}>
						{view.tiesHeading}
					</th>
				</tr>
				{#each view.ties as row (row.criterion)}
					<tr>
						{@render criterionHeader(row)}
						{#each view.columns as column, i (column.id)}
							<td class={CELL}>
								<strong class="font-bold tabular-nums">
									{row.entries[i]?.score}<span class="sr-only"> out of 5</span>
								</strong>
								{@render notes(row.entries[i]?.justification ?? '')}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		{/if}

		{#if view.metrics.length > 0}
			<tbody>
				<tr>
					<th scope="rowgroup" colspan={view.columns.length + 1} class={SECTION_HEADER}>
						Speed and length{view.lastTurn ? `, turn ${view.lastTurn}` : ''}
						{#if view.hasSharedLocalTiming}
							<p class="mt-1 text-sm font-normal text-fg-muted">
								Local models ran at the same time, so these times may not reflect their speed alone.
							</p>
						{/if}
					</th>
				</tr>
				{#each view.metrics as metric (metric.label)}
					<tr>
						<th scope="row" class={ROW_HEADER}>{metric.label}</th>
						{#each view.columns as column, i (column.id)}
							{@const cell = metric.cells[i]}
							<td class={CELL}>
								{#if cell}
									<div class="flex items-center gap-3 tabular-nums">
										<span class={cell.isBest ? 'font-bold text-accent-fg' : ''}>{cell.text}</span>
										{#if metric.label === 'Total time'}
											<span class="flex-1" aria-hidden="true">
												<span
													class="block h-1.5 rounded-r {cell.isBest
														? 'bg-accent-fg'
														: 'bg-fg-subtle'}"
													style:width="{cell.share * 100}%"
												></span>
											</span>
										{/if}
									</div>
								{:else}
									<span class="text-fg-muted">Not recorded</span>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		{/if}
	</table>
</div>
