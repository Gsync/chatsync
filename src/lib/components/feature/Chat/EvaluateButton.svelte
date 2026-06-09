<script lang="ts">
	import {
		getEvaluation,
		isEvaluating,
		evaluateTurn,
		setConversationJudge,
		getConversationJudgeModelId,
		openDrawer
	} from '$lib/state/evaluation.svelte';
	import { getAvailableModels } from '$lib/state/chatStore.svelte';
	import ModelSelector from './ModelSelector.svelte';
	import { SvelteMap } from 'svelte/reactivity';

	interface Props {
		messageId: string;
		conversationId: string;
		allPanesComplete: boolean;
		activePaneCount: number;
	}

	let { messageId, conversationId, allPanesComplete, activePaneCount }: Props = $props();

	let evaluation = $derived(getEvaluation(messageId));
	let evaluating = $derived(isEvaluating(messageId));
	let judgeModelId = $derived(getConversationJudgeModelId());
	let availableModels = $derived(getAvailableModels());

	let showJudgePicker = $state(false);

	let canEvaluate = $derived(allPanesComplete && activePaneCount >= 2 && !evaluating);

	let modelsByProvider = $derived.by(() => {
		const grouped = new SvelteMap<string, typeof availableModels>();
		for (const m of availableModels) {
			const label = m.provider.charAt(0).toUpperCase() + m.provider.slice(1);
			if (!grouped.has(label)) grouped.set(label, []);
			grouped.get(label)!.push(m);
		}
		return grouped;
	});

	async function handleEvaluate() {
		if (!canEvaluate) return;
		const judge = judgeModelId ?? availableModels[0]?.id;
		if (!judge) return;
		showJudgePicker = false;
		const result = await evaluateTurn(conversationId, messageId, judge);
		if (result.ok) openDrawer(messageId);
	}

	async function handleJudgeSelect(modelId: string) {
		showJudgePicker = false;
		await setConversationJudge(conversationId, modelId);
		const result = await evaluateTurn(conversationId, messageId, modelId);
		if (result.ok) openDrawer(messageId);
	}
</script>

{#if activePaneCount >= 2}
	<div class="relative">
		{#if evaluating}
			<span class="flex items-center gap-1 text-xs text-zinc-500">
				<svg class="h-3 w-3 animate-spin" fill="none" viewBox="0 0 24 24">
					<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"
					></circle>
					<path
						class="opacity-75"
						fill="currentColor"
						d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
					></path>
				</svg>
				Evaluating…
			</span>
		{:else}
			<button
				onclick={() => {
					if (judgeModelId) {
						handleEvaluate();
					} else {
						showJudgePicker = !showJudgePicker;
					}
				}}
				disabled={!canEvaluate}
				class="flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500"
				aria-label={evaluation ? 'Re-evaluate this turn' : 'Evaluate this turn'}
				title={!allPanesComplete
					? 'Wait for all panes to finish'
					: activePaneCount < 2
						? 'Need at least 2 panes'
						: evaluation
							? 'Re-evaluate'
							: 'Evaluate'}
			>
				<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
					/>
				</svg>
				{evaluation ? 'Re-evaluate' : 'Evaluate'}
			</button>
		{/if}

		{#if showJudgePicker}
			<div
				class="absolute bottom-full left-0 z-20 mb-1 w-56 rounded-lg border border-zinc-700 bg-zinc-900 p-2 shadow-xl"
			>
				<p class="mb-1.5 px-1 text-xs text-zinc-400">Select judge model</p>
				<ModelSelector
					{modelsByProvider}
					selectedModelId={judgeModelId ?? ''}
					onSelect={handleJudgeSelect}
				/>
			</div>
		{/if}
	</div>
{/if}
