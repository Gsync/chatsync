<script lang="ts">
	import type { ResultSummary } from '$lib/types/database';
	import { CAUSE_LABELS, formatDuration, getReplyMark, MARK_LABELS } from '$lib/utils/run';
	import StatusLabel from './StatusLabel.svelte';

	interface Props {
		results: ResultSummary[];
		openId: string | null;
		onToggle: (id: string) => void;
	}

	let { results, openId, onToggle }: Props = $props();

	const HEADING =
		'sticky top-0 z-10 bg-canvas px-3 pt-6 pb-2 font-normal shadow-[inset_0_-1px_0_var(--color-line-subtle)]';
	const NUMBER = 'px-3 py-2 text-right text-fg-muted tabular-nums';

	// Beside an open result there is no room for time and tokens.
	let metric = $derived(openId ? 'hidden md:table-cell xl:hidden' : 'hidden md:table-cell');

	function describeMetrics(result: ResultSummary): string {
		const { status, totalLatencyMs, inputTokens, outputTokens } = result;
		const time = totalLatencyMs === null ? '' : formatDuration(totalLatencyMs);
		if (status !== 'done') return time;
		const tokens =
			inputTokens === null && outputTokens === null
				? 'Tokens not reported'
				: `${inputTokens ?? '–'} in, ${outputTokens ?? '–'} out`;
		return [time, tokens].filter(Boolean).join(' · ');
	}
</script>

{#snippet tokens(result: ResultSummary, count: number | null)}
	<td class="{NUMBER} {metric}">
		{#if result.status !== 'done'}
			<!-- Without a reply there is nothing to count. -->
		{:else if count === null}
			<span class="text-fg-subtle" aria-hidden="true">–</span>
			<span class="sr-only">Not reported</span>
		{:else}
			{count.toLocaleString()}
		{/if}
	</td>
{/snippet}

<table class="w-full table-fixed text-left text-sm">
	<thead class="text-[13px] text-fg-muted">
		<tr>
			<th class={HEADING}>Test case</th>
			<th class="{HEADING} w-29 md:w-30">Status</th>
			<th class="{HEADING} {metric} w-24 text-right">Time</th>
			<th class="{HEADING} {metric} w-26 text-right">Tokens in</th>
			<th class="{HEADING} {metric} w-26 text-right">Tokens out</th>
		</tr>
	</thead>
	<tbody>
		{#each results as result (result.id)}
			{@const isOpen = result.id === openId}
			{@const mark = result.status === 'done' ? getReplyMark(result) : null}
			{@const metrics = describeMetrics(result)}
			<tr
				class="group relative border-b border-line-subtle {isOpen
					? 'bg-raised'
					: 'hover:bg-surface'}"
			>
				<td class="px-3 py-2">
					<!-- The margin keeps a row that is scrolled into view clear of the sticky head. -->
					<button
						id="result-{result.id}"
						type="button"
						onclick={() => onToggle(result.id)}
						aria-expanded={isOpen}
						title={result.name}
						class="block w-full cursor-pointer scroll-mt-16 scroll-mb-4 truncate text-left font-medium text-fg underline-offset-3 group-hover:underline after:absolute after:inset-0"
					>
						{result.name}
					</button>
					{#if mark}
						<span class="block text-[13px] wrap-anywhere text-warning-fg">{MARK_LABELS[mark]}</span>
					{:else if result.status === 'error' && result.errorCause}
						<span class="block text-[13px] wrap-anywhere text-danger-fg">
							{CAUSE_LABELS[result.errorCause]}
						</span>
					{/if}
					{#if metrics}
						<span class="block text-[13px] text-fg-muted md:hidden">{metrics}</span>
					{/if}
				</td>
				<td class="px-3 py-2"><StatusLabel status={result.status} /></td>
				<td class="{NUMBER} {metric}">
					{result.totalLatencyMs === null ? '' : formatDuration(result.totalLatencyMs)}
				</td>
				{@render tokens(result, result.inputTokens)}
				{@render tokens(result, result.outputTokens)}
			</tr>
		{/each}
	</tbody>
</table>
