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
	import { getAvailableModels, getTurnMessageIds } from '$lib/state/chatStore.svelte';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import type { EvaluationWithScores } from '$lib/types/database';
	import { buildEvaluationView, currentCoverageLabel } from '$lib/utils/evaluationView';
	import Markdown from 'svelte-exmarkdown';
	import EvaluationTable from './EvaluationTable.svelte';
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

	const pickerId = $props.id();
	let historyRuns = $state<EvaluationWithScores[]>([]);
	let historyLoading = $state(false);
	let historyLoaded = $state(false);
	let selectedRunId = $state<string | null>(null);
	let reEvalError = $state<string | null>(null);
	let showNotes = $state(false);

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

	let turnIds = $derived(getTurnMessageIds());
	let view = $derived(displayedRun && buildEvaluationView(displayedRun, turnIds));
	let coverage = $derived(displayedRun && currentCoverageLabel(displayedRun, turnIds));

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
		if (modelId !== judgeModelId) await setConversationJudge(conversationId, modelId);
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
	class="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[85vh] max-w-6xl overflow-y-auto rounded-t-2xl border border-b-0 border-zinc-800 bg-zinc-950 shadow-2xl"
	role="dialog"
	aria-modal="true"
	aria-label="Evaluation comparison"
>
	<!-- Handle -->
	<div class="sticky top-0 z-10 bg-zinc-950 px-4 pt-3 pb-2 md:px-6">
		<div class="mx-auto mb-2 h-1 w-10 rounded-full bg-zinc-700"></div>

		<!-- Header row -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h2 class="text-sm font-semibold text-zinc-100">Evaluation</h2>

				{#if displayedRun}
					<span class="text-sm text-zinc-400">
						{formatDate(displayedRun.createdAt)} · judged by {displayedRun.judgeModelName}
						{#if coverage}· {coverage}{/if}
					</span>
				{/if}

				<!-- History selector -->
				{#if historyLoading}
					<span class="text-sm text-zinc-400">Loading…</span>
				{:else if !historyLoaded}
					<button
						onclick={loadHistory}
						class="min-h-11 cursor-pointer rounded-lg px-2.5 text-sm text-zinc-400 transition-colors hover:bg-zinc-800"
						aria-label="Load evaluation history"
					>
						History
					</button>
				{:else if historyRuns.length > 1}
					<select
						value={displayedRun?.id}
						onchange={(e) => (selectedRunId = e.currentTarget.value)}
						class="min-h-11 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 text-sm text-zinc-300 focus:outline-none focus:ring-1 focus:ring-emerald-500"
						aria-label="Select evaluation run"
					>
						{#each historyRuns as run (run.id)}
							<option value={run.id}>{formatDate(run.createdAt)} — {run.judgeModelName}</option>
						{/each}
					</select>
				{:else}
					<span class="text-sm text-zinc-400">No earlier runs</span>
				{/if}
			</div>

			<div class="flex items-center gap-1">
				<ModelSelector
					popoverId={pickerId}
					{modelsByProvider}
					selectedModelId={judgeModelId ?? ''}
					onSelect={handleJudgeSelect}
				/>

				{#if evaluating}
					<button
						onclick={() => cancelEvaluation(messageId)}
						class="min-h-11 cursor-pointer rounded-lg px-3 text-sm text-zinc-400 hover:bg-zinc-800"
					>
						Cancel
					</button>
				{:else}
					<button
						popovertarget={pickerId}
						class="min-h-11 cursor-pointer rounded-lg px-3 text-sm text-zinc-400 transition-colors hover:bg-zinc-800"
					>
						Re-evaluate
					</button>
				{/if}

				<button
					onclick={closeDrawer}
					class="flex size-11 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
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
	<div class="px-4 pb-10 md:px-6">
		{#if reEvalError}
			<div class="mb-3 rounded-lg bg-red-950/50 px-3 py-2 text-xs text-red-300">{reEvalError}</div>
		{/if}

		{#if evaluating}
			<div
				role="status"
				class="flex items-center justify-center gap-2 py-8 text-sm text-zinc-400"
			>
				<svg
					class="h-4 w-4 animate-spin text-emerald-500"
					fill="none"
					viewBox="0 0 24 24"
					aria-hidden="true"
				>
					<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"
					></circle>
					<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
					></path>
				</svg>
				Evaluating…
			</div>
		{/if}
		{#if view}
			<div class="flex flex-col gap-6 pt-4">
				<div class="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
					<div class="flex max-w-[700px] flex-[1_1_480px] flex-col gap-2">
						{#if view.headline}
							<h3 class="text-[28px] leading-tight font-semibold tracking-tight text-balance text-zinc-100">
								{view.headline}
							</h3>
						{/if}
						{#if view.verdict}
							<div>
								<p class="text-sm text-zinc-400">Judge's analysis</p>
								<div class="text-base text-pretty text-zinc-300">
									<Markdown md={view.verdict} />
								</div>
							</div>
						{/if}
					</div>
					<button
						type="button"
						onclick={() => (showNotes = !showNotes)}
						aria-expanded={showNotes}
						class="min-h-11 cursor-pointer rounded-lg border border-zinc-700 px-4.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
					>
						{showNotes ? 'Hide notes' : 'Show notes'}
					</button>
				</div>

				{#if view.columns.some((column) => column.isSelfEvaluated)}
					<div
						class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-amber-400/10 py-1 pr-2 pl-4 text-sm text-amber-200"
					>
						<div class="flex min-h-11 items-center gap-2.5">
							<svg
								class="h-4.5 w-4.5 shrink-0"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
								aria-hidden="true"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 001.7 3h16.6a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"
								/>
							</svg>
							<span>
								{displayedRun?.judgeModelName} judged its own answer, so its score may be biased.
							</span>
						</div>
						{#if !evaluating}
							<button
								popovertarget={pickerId}
								class="min-h-11 cursor-pointer px-3 font-semibold underline underline-offset-3"
							>
								Try another judge
							</button>
						{/if}
					</div>
				{/if}

				<EvaluationTable {view} {showNotes} />
			</div>
		{:else}
			<p class="py-8 text-center text-sm text-zinc-500">No evaluation yet.</p>
		{/if}
	</div>
</div>
