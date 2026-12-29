<script lang="ts">
	import TextBox from '$lib/components/feature/Datasets/TextBox.svelte';
	import type { RunResult } from '$lib/types/database';
	import { formatDuration, getReplyMark, MARK_LABELS } from '$lib/utils/run';

	let { result }: { result: RunResult } = $props();

	const WAITING = 'rounded-lg border border-dashed border-line px-3 py-2.5 text-fg-muted';

	let isEmpty = $derived(!result.reply?.trim());
	let mark = $derived(getReplyMark({ finishReason: result.finishReason, isEmpty }));

	function describeMetrics(): string[] {
		const { totalLatencyMs, inputTokens, outputTokens } = result;
		const tokens = [
			...(inputTokens === null ? [] : [`${inputTokens.toLocaleString()} tokens in`]),
			...(outputTokens === null ? [] : [`${outputTokens.toLocaleString()} tokens out`])
		];
		const time = totalLatencyMs === null ? [] : [formatDuration(totalLatencyMs)];
		return [...time, ...(tokens.length > 0 ? tokens : ['Tokens not reported'])];
	}
</script>

{#if result.status === 'waiting'}
	<p class={WAITING}>Waiting for its turn.</p>
{:else if result.status === 'running' && !result.startedAt}
	<p class={WAITING}>Getting the model ready.</p>
{:else if result.status === 'running'}
	<p class={WAITING}>The model is replying. The reply appears here when it is complete.</p>
{:else if result.status === 'not_run' && result.startedAt}
	<p class={WAITING}>
		Not run. The request was cut short, so no reply was saved. The provider may still charge for it.
	</p>
{:else if result.status === 'not_run'}
	<p class={WAITING}>Not run. Nothing was sent for this test case.</p>
{:else if result.status === 'error'}
	<p class="rounded-lg bg-danger-surface px-3 py-2 wrap-anywhere text-danger-fg">
		{result.errorMessage}
	</p>
{:else}
	{#if mark && mark !== 'empty'}
		<p class="text-[13px] text-warning-fg">{MARK_LABELS[mark]}</p>
	{/if}
	{#if result.isTemperatureIgnored}
		<p class="text-[13px] text-warning-fg">
			This model doesn't support temperature, so its default was used.
		</p>
	{/if}
	{#if isEmpty}
		<p class={WAITING}>{MARK_LABELS.empty}</p>
	{:else}
		<TextBox label="New reply" isTall>{result.reply}</TextBox>
	{/if}
	<p class="flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-fg-muted">
		{#each describeMetrics() as metric (metric)}
			<span>{metric}</span>
		{/each}
	</p>
{/if}
