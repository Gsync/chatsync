<script lang="ts">
	import {
		getLatestRun,
		isEvaluating,
		cancelEvaluation,
		evaluateChat,
		setConversationJudge,
		getContextNote,
		getConversationJudgeModelId,
		openDrawer
	} from '$lib/state/evaluation.svelte';
	import {
		getAvailableModels,
		getCurrentConversationId,
		getIsTurnInProgress,
		getTurnMessageIds,
		startNewChat
	} from '$lib/state/chatStore.svelte';
	import {
		getJudgePickerNotes,
		isJudgeOverLimit,
		type JudgeAvailability
	} from '$lib/utils/judgeAvailability';
	import ModelSelector from './ModelSelector.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { SvelteMap } from 'svelte/reactivity';

	interface Props {
		availability: JudgeAvailability;
	}

	let { availability }: Props = $props();

	let conversationId = $derived(getCurrentConversationId());
	let messageId = $derived(getTurnMessageIds().at(-1));
	let latestRun = $derived(getLatestRun());
	let evaluating = $derived(isEvaluating());
	let judgeModelId = $derived(getConversationJudgeModelId());
	let availableModels = $derived(getAvailableModels());

	let needsPicker = $derived(
		!!latestRun || !judgeModelId || isJudgeOverLimit(availability, judgeModelId)
	);
	let note = $derived(getContextNote() ?? availability.earlyNote);

	let disabledReason = $derived.by(() => {
		if (getIsTurnInProgress()) return 'Wait for all panes to finish';
		return messageId ? availability.blockedReason : 'Send a message first';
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

	async function runEvaluation(modelId: string) {
		if (!conversationId || !messageId) return;
		const result = await evaluateChat({ conversationId, messageId, judgeModelId: modelId });
		if (result.ok) openDrawer();
	}

	function handleEvaluate() {
		if (judgeModelId) runEvaluation(judgeModelId);
	}

	function handleJudgeSelect(modelId: string) {
		if (conversationId && modelId !== judgeModelId) setConversationJudge(conversationId, modelId);
		runEvaluation(modelId);
	}
</script>

{#snippet evaluateButton({ props }: { props: Record<string, unknown> })}
	<Button
		variant="secondary"
		{...props}
		disabled={disabledReason !== null}
		class="flex h-10 shrink-0 items-center gap-2"
		aria-label={latestRun ? 'Re-evaluate this chat' : 'Evaluate this chat'}
		title={disabledReason ?? (latestRun ? 'Re-evaluate' : 'Evaluate')}
	>
		<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
			/>
		</svg>
		{latestRun ? 'Re-evaluate' : 'Evaluate'}
	</Button>
{/snippet}

<div class="flex flex-wrap items-center justify-end gap-2">
	{#if availability.blockedReason && !evaluating}
		<p class="max-w-80 text-xs text-fg-muted">{availability.blockedReason}</p>
		<Button variant="ghost" onclick={startNewChat} class="h-10 shrink-0">New chat</Button>
	{:else if note}
		<p class="max-w-80 text-xs text-fg-muted">{note}</p>
	{/if}

	{#if evaluating}
		<span class="flex h-10 items-center gap-2 px-3 text-sm text-fg-muted">
			<svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
				<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"
				></circle>
				<path
					class="opacity-75"
					fill="currentColor"
					d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
				></path>
			</svg>
			Evaluating…
			<button onclick={cancelEvaluation} class="cursor-pointer text-fg-muted hover:text-fg">
				Cancel
			</button>
		</span>
	{:else if needsPicker}
		<ModelSelector
			trigger={evaluateButton}
			{modelsByProvider}
			selectedModelId={judgeModelId ?? ''}
			onSelect={handleJudgeSelect}
			notes={getJudgePickerNotes(availability, availableModels)}
			isDisabled={(modelId) => isJudgeOverLimit(availability, modelId)}
		/>
	{:else}
		{@render evaluateButton({ props: { onclick: handleEvaluate } })}
	{/if}
</div>
