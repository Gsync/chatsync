<script lang="ts">
	import {
		getEvaluation,
		isEvaluating,
		cancelEvaluation,
		closeDrawer,
		evaluateTurn,
		setConversationJudge,
		getConversationJudgeModelId
	} from '$lib/state/evaluation.svelte';
	import { getAvailableModels } from '$lib/state/chatStore.svelte';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import type { EvaluationWithScores } from '$lib/types/database';
	import RadarChart from './RadarChart.svelte';
	import CriteriaBars from './CriteriaBars.svelte';
	import ModelSelector from './ModelSelector.svelte';
	import { SvelteMap } from 'svelte/reactivity';

	interface Props {
		messageId: string;
		conversationId: string;
	}

	let { messageId, conversationId }: Props = $props();

	let evaluation = $derived(getEvaluation(messageId));
	let evaluating = $derived(isEvaluating(messageId));
	let judgeModelId = $derived(getConversationJudgeModelId());
	let availableModels = $derived(getAvailableModels());

	let showBars = $state(false);
	const pickerId = $props.id();
	let runAfterSelect = $state(false);
	let historyRuns = $state<EvaluationWithScores[]>([]);
	let historyLoading = $state(false);
	let historyLoaded = $state(false);
	let selectedRunId = $state<string | null>(null);
	let reEvalError = $state<string | null>(null);

	// Derive displayed run (from history or current)
	let displayedRun = $derived.by(() => {
		if (selectedRunId && historyRuns.length) {
			return historyRuns.find((r) => r.id === selectedRunId) ?? evaluation;
		}
		return evaluation;
	});

	let modelsByProvider = $derived.by(() => {
		const grouped = new SvelteMap<string, typeof availableModels>();
		for (const m of availableModels) {
			const label = m.provider.charAt(0).toUpperCase() + m.provider.slice(1);
			if (!grouped.has(label)) grouped.set(label, []);
			grouped.get(label)!.push(m);
		}
		return grouped;
	});

	// Radar/bars datasets — one per pane
	const PANE_COLORS = ['#10b981', '#3b82f6', '#f59e0b'];

	function paneLabel(score: EvaluationWithScores['scores'][number], index: number) {
		const modelName = score.assistantResponse?.modelName;
		return modelName ? `Pane ${index + 1} · ${modelName}` : `Pane ${index + 1}`;
	}

	let criteria = $derived.by(() => {
		const first = displayedRun?.scores?.[0];
		return first?.criteria.map((c) => c.criterion) ?? [];
	});

	let datasets = $derived.by(() => {
		if (!displayedRun) return [];
		return (displayedRun.scores ?? []).map((score, i) => ({
			label: paneLabel(score, i),
			scores: score.criteria.map((c) => c.score),
			color: PANE_COLORS[i % PANE_COLORS.length]
		}));
	});

	async function loadHistory() {
		if (historyLoaded) return;
		historyLoading = true;
		try {
			const res = await safeRequestJson<EvaluationWithScores[]>(
				`/api/conversations/${conversationId}/messages/${messageId}/evaluations`
			);
			if (res.ok) {
				historyRuns = res.data;
				historyLoaded = true;
			}
		} finally {
			historyLoading = false;
		}
	}

	async function handleJudgeSelect(modelId: string) {
		const shouldRun = runAfterSelect;
		if (modelId !== judgeModelId) await setConversationJudge(conversationId, modelId);
		if (!shouldRun) return;
		reEvalError = null;
		const result = await evaluateTurn(conversationId, messageId, modelId);
		if (result.error === 'Cancelled') return;
		if (!result.ok) reEvalError = result.error ?? 'Failed';
		else {
			historyLoaded = false;
			selectedRunId = null;
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (document.getElementById(pickerId)?.matches(':popover-open')) return;
		closeDrawer();
	}

	function formatDate(d: string | Date) {
		return new Date(d).toLocaleString(undefined, {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Scrim -->
<div
	class="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity"
	onclick={closeDrawer}
	aria-hidden="true"
></div>

<!-- Drawer -->
<div
	class="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-zinc-800 bg-zinc-950 shadow-2xl"
	role="dialog"
	aria-modal="true"
	aria-label="Evaluation comparison"
>
	<!-- Handle -->
	<div class="sticky top-0 z-10 bg-zinc-950 px-4 pt-3 pb-2">
		<div class="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-700"></div>

		<!-- Header row -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-2">
				<h2 class="text-sm font-semibold text-zinc-100">Evaluation</h2>

				{#if displayedRun}
					<span class="text-xs text-zinc-500">{formatDate(displayedRun.createdAt)}</span>
				{/if}

				<!-- History selector -->
				<button
					onclick={async () => {
						await loadHistory();
					}}
					class="rounded px-2 py-0.5 text-xs text-zinc-400 transition-colors hover:bg-zinc-800"
					aria-label="Load evaluation history"
				>
					History
				</button>

				{#if historyLoading}
					<span class="text-xs text-zinc-500">Loading…</span>
				{:else if historyLoaded && historyRuns.length > 1}
					<select
						bind:value={selectedRunId}
						class="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-emerald-500"
						aria-label="Select evaluation run"
					>
						{#each historyRuns as run (run.id)}
							<option value={run.id}>{formatDate(run.createdAt)} — {run.judgeModelName}</option>
						{/each}
					</select>
				{/if}
			</div>

			<div class="flex items-center gap-2">
				<button
					popovertarget={pickerId}
					onclick={() => (runAfterSelect = false)}
					disabled={evaluating}
					class="max-w-40 truncate rounded px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 disabled:opacity-40"
					aria-label="Change judge model"
				>
					Judge: {availableModels.find((model) => model.id === judgeModelId)?.name ?? judgeModelId ?? 'none'}
				</button>
				<ModelSelector
					popoverId={pickerId}
					{modelsByProvider}
					selectedModelId={judgeModelId ?? ''}
					onSelect={handleJudgeSelect}
				/>

				{#if evaluating}
					<button
						onclick={() => cancelEvaluation(messageId)}
						class="rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800"
					>
						Cancel
					</button>
				{:else}
					<button
						popovertarget={pickerId}
						onclick={() => (runAfterSelect = true)}
						class="rounded px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800"
					>
						Re-evaluate
					</button>
				{/if}

				<button
					onclick={closeDrawer}
					class="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
					aria-label="Close evaluation drawer"
				>
					<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M6 18L18 6M6 6l12 12"
						/>
					</svg>
				</button>
			</div>
		</div>
	</div>

	<!-- Body -->
	<div class="px-4 pb-6">
		{#if reEvalError}
			<div class="mb-3 rounded-lg bg-red-950/50 px-3 py-2 text-xs text-red-300">{reEvalError}</div>
		{/if}

		{#if evaluating}
			<div class="py-8 text-center text-sm text-zinc-400">Evaluating…</div>
		{/if}
		{#if displayedRun}
			<!-- Verdict -->
			{#if displayedRun.verdict}
				<p class="mb-4 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-300">
					{displayedRun.verdict}
				</p>
			{/if}

			<!-- Chart toggle -->
			<div class="mb-3 flex items-center gap-2">
				<button
					onclick={() => (showBars = false)}
					class="rounded px-2 py-0.5 text-xs transition-colors {!showBars
						? 'bg-zinc-700 text-zinc-100'
						: 'text-zinc-400 hover:bg-zinc-800'}"
					aria-pressed={!showBars}
				>
					Radar
				</button>
				<button
					onclick={() => (showBars = true)}
					class="rounded px-2 py-0.5 text-xs transition-colors {showBars
						? 'bg-zinc-700 text-zinc-100'
						: 'text-zinc-400 hover:bg-zinc-800'}"
					aria-pressed={showBars}
				>
					Bars
				</button>
			</div>

			{#if !showBars}
				<RadarChart {criteria} {datasets} />
			{:else}
				<CriteriaBars {criteria} {datasets} />
			{/if}

			<!-- Per-pane cards -->
			<div class="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each displayedRun.scores ?? [] as score, i (score.id)}
					<div class="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
						<div class="mb-2 flex items-center justify-between">
							<span class="min-w-0 truncate text-xs font-medium text-zinc-300">{paneLabel(score, i)}</span>
							<div class="flex items-center gap-1.5">
								{#if score.rank !== null}
									<span
										class="rounded-full border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-xs tabular-nums text-zinc-300"
									>
										#{score.rank}
									</span>
								{/if}
								<span
									class="tabular-nums text-sm font-semibold {score.overall >= 4
										? 'text-emerald-400'
										: score.overall >= 3
											? 'text-amber-400'
											: 'text-red-400'}"
								>
									{score.overall}/5
								</span>
							</div>
						</div>

						{#if score.isSelfEvaluated}
							<div
								class="mb-2 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs text-zinc-500"
							>
								Self-evaluated
							</div>
						{/if}

						{#if score.summary}
							<p class="mb-2 text-xs text-zinc-400">{score.summary}</p>
						{/if}

						<div class="space-y-1">
							{#each score.criteria as c (c.criterion)}
								<div class="flex items-center justify-between gap-1">
									<span class="min-w-0 truncate text-xs text-zinc-500">{c.criterion}</span>
									<span
										class="shrink-0 tabular-nums text-xs font-medium {c.score >= 4
											? 'text-emerald-400'
											: c.score >= 3
												? 'text-amber-400'
												: 'text-red-400'}"
									>
										{c.score}
									</span>
								</div>
								{#if c.justification}
									<p class="text-xs text-zinc-600 italic">{c.justification}</p>
								{/if}
							{/each}
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<p class="py-8 text-center text-sm text-zinc-500">No evaluation yet.</p>
		{/if}
	</div>
</div>
