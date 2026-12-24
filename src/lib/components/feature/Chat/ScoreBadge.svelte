<script lang="ts">
	import { getLatestRun, isEvaluating, openDrawer } from '$lib/state/evaluation.svelte';
	import { getTurnMessageIds } from '$lib/state/chatStore.svelte';
	import { currentCoverageLabel, overallScore } from '$lib/utils/evaluationView';

	interface Props {
		modelId: string;
	}

	let { modelId }: Props = $props();

	let evaluation = $derived(getLatestRun());
	let evaluating = $derived(isEvaluating());
	let score = $derived(
		evaluation?.scores.find((s) => s.assistantResponse?.modelId === modelId) ?? null
	);
	let coverage = $derived(evaluation && currentCoverageLabel(evaluation, getTurnMessageIds()));
	let overall = $derived(evaluation && score && overallScore(score, evaluation));
	let rank = $derived(score?.rank ?? null);
	let isSelfEvaluated = $derived(score?.isSelfEvaluated ?? false);

	function tierClass(v: number): string {
		if (v >= 4) return 'bg-emerald-950 border-emerald-800 text-emerald-300';
		if (v >= 3) return 'bg-amber-950 border-amber-800 text-amber-300';
		return 'bg-red-950 border-red-800 text-red-300';
	}

	function tierIcon(v: number): string {
		if (v >= 4) return '✓';
		if (v >= 3) return '~';
		return '✗';
	}
</script>

{#if evaluating && overall === null}
	<div class="flex items-center gap-1.5">
		<div class="h-5 w-16 animate-pulse rounded-full bg-zinc-700" aria-label="Evaluating…"></div>
	</div>
{:else if overall !== null}
	<div class="flex flex-wrap items-center gap-1.5">
		<button
			onclick={openDrawer}
			class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs tabular-nums transition-opacity hover:opacity-80 {tierClass(overall)}"
			aria-label="Score {overall}/5 — click to see full evaluation"
		>
			<span aria-hidden="true">{tierIcon(overall)}</span>
			<span>{overall}/5</span>
		</button>

		{#if rank !== null}
			<span
				class="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-xs tabular-nums text-zinc-300"
				aria-label="Rank {rank}"
			>
				#{rank}
			</span>
		{/if}

		{#if isSelfEvaluated}
			<span
				class="rounded-full border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-xs text-zinc-500"
				title="Evaluated by its own model"
			>
				self-eval
			</span>
		{/if}

		{#if coverage}
			<span class="text-xs text-zinc-400">{coverage}</span>
		{/if}
	</div>
{/if}
