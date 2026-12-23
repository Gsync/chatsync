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
	import { buildEvaluationView } from '$lib/utils/evaluationView';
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

	let view = $derived(displayedRun && buildEvaluationView(displayedRun));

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
	<div class="sticky top-0 z-10 mx-auto max-w-6xl bg-zinc-950 px-4 pt-3 pb-2">
		<div class="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-700"></div>

		<!-- Header row -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-2">
				<h2 class="text-sm font-semibold text-zinc-100">Evaluation</h2>

				{#if displayedRun}
					<span class="text-xs text-zinc-400">
						{formatDate(displayedRun.createdAt)} · judged by {displayedRun.judgeModelName}
					</span>
				{/if}

				<!-- History selector -->
				{#if historyLoading}
					<span class="text-xs text-zinc-500">Loading…</span>
				{:else if !historyLoaded}
					<button
						onclick={loadHistory}
						class="rounded px-2 py-0.5 text-xs text-zinc-400 transition-colors hover:bg-zinc-800"
						aria-label="Load evaluation history"
					>
						History
					</button>
				{:else if historyRuns.length > 1}
					<select
						value={displayedRun?.id}
						onchange={(e) => (selectedRunId = e.currentTarget.value)}
						class="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-emerald-500"
						aria-label="Select evaluation run"
					>
						{#each historyRuns as run (run.id)}
							<option value={run.id}>{formatDate(run.createdAt)} — {run.judgeModelName}</option>
						{/each}
					</select>
				{:else}
					<span class="text-xs text-zinc-500">No earlier runs</span>
				{/if}
			</div>

			<div class="flex items-center gap-2">
				<button
					popovertarget={pickerId}
					onclick={() => (runAfterSelect = false)}
					disabled={evaluating}
					class="max-w-56 truncate rounded px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 disabled:opacity-40"
					aria-label="Change judge model"
				>
					Next judge: {availableModels.find((model) => model.id === judgeModelId)?.name ?? judgeModelId ?? 'none'}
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
	<div class="mx-auto max-w-6xl px-4 pb-6">
		{#if reEvalError}
			<div class="mb-3 rounded-lg bg-red-950/50 px-3 py-2 text-xs text-red-300">{reEvalError}</div>
		{/if}

		{#if evaluating}
			<div class="py-8 text-center text-sm text-zinc-400">Evaluating…</div>
		{/if}
		{#if view}
			<!-- Verdict -->
			{#if view.headline || view.verdict}
				<div class="my-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3">
					{#if view.headline}
						<p class="font-semibold text-zinc-100">{view.headline}</p>
					{/if}
					{#if view.verdict}
						<div class="mt-1 text-sm text-zinc-300"><Markdown md={view.verdict} /></div>
					{/if}
				</div>
			{/if}

			<EvaluationTable {view} />
		{:else}
			<p class="py-8 text-center text-sm text-zinc-500">No evaluation yet.</p>
		{/if}
	</div>
</div>
