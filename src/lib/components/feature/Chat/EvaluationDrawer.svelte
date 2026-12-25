<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		getLatestRun,
		getEvaluationError,
		isEvaluating,
		cancelEvaluation,
		closeDrawer,
		evaluateChat,
		setConversationJudge,
		getContextNote,
		getConversationJudgeModelId
	} from '$lib/state/evaluation.svelte';
	import {
		getAvailableModels,
		getIsTurnInProgress,
		getTurnMessageIds,
		startNewChat
	} from '$lib/state/chatStore.svelte';
	import {
		getJudgePickerNotes,
		isJudgeOverLimit,
		type JudgeAvailability
	} from '$lib/utils/judgeAvailability';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import type { EvaluationWithScores } from '$lib/types/database';
	import {
		buildEvaluationView,
		coverageLabel,
		currentCoverageLabel
	} from '$lib/utils/evaluationView';
	import Markdown from 'svelte-exmarkdown';
	import EvaluationTable from './EvaluationTable.svelte';
	import ModelSelector from './ModelSelector.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { SvelteMap } from 'svelte/reactivity';

	interface Props {
		conversationId: string;
		availability: JudgeAvailability;
	}

	let { conversationId, availability }: Props = $props();

	let evaluation = $derived(getLatestRun());
	let evaluating = $derived(isEvaluating());
	let evaluationError = $derived(getEvaluationError());
	let contextNote = $derived(getContextNote());
	let judgeModelId = $derived(getConversationJudgeModelId());
	let availableModels = $derived(getAvailableModels());

	let disabledReason = $derived(
		getIsTurnInProgress() ? 'Wait for all panes to finish' : availability.blockedReason
	);

	let historyRuns = $state<EvaluationWithScores[]>([]);
	let historyLoading = $state(false);
	let historyLoaded = $state(false);
	let selectedRunId = $state<string | null>(null);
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
				`/api/conversations/${conversationId}/evaluations`
			);
			if (res.ok) {
				historyRuns = res.data;
				historyLoaded = true;
			}
		} finally {
			historyLoading = false;
		}
	}

	function handleJudgeSelect(modelId: string) {
		const messageId = turnIds.at(-1);
		if (!messageId) return;
		if (modelId !== judgeModelId) setConversationJudge(conversationId, modelId);
		evaluateChat({ conversationId, messageId, judgeModelId: modelId });
	}

	function formatDate(d: string | Date) {
		return new Date(d).toLocaleString(undefined, {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function formatOption(run: EvaluationWithScores) {
		return [formatDate(run.createdAt), run.judgeModelName, coverageLabel(run, turnIds)]
			.filter(Boolean)
			.join(' - ');
	}
</script>

{#snippet judgePicker(trigger: Snippet<[{ props: Record<string, unknown> }]>)}
	<ModelSelector
		{trigger}
		{modelsByProvider}
		selectedModelId={judgeModelId ?? ''}
		onSelect={handleJudgeSelect}
		notes={getJudgePickerNotes(availability, availableModels)}
		isDisabled={(modelId) => isJudgeOverLimit(availability, modelId)}
	/>
{/snippet}

{#snippet reevaluateTrigger({ props }: { props: Record<string, unknown> })}
	<Button
		variant="ghost"
		{...props}
		disabled={disabledReason !== null}
		title={disabledReason}
		class="min-h-11"
	>
		Re-evaluate
	</Button>
{/snippet}

{#snippet otherJudgeTrigger({ props }: { props: Record<string, unknown> })}
	<button
		{...props}
		class="min-h-11 cursor-pointer px-3 font-semibold underline underline-offset-3"
	>
		Try another judge
	</button>
{/snippet}

<div class="max-h-[85vh] overflow-y-auto">
	<!-- Handle -->
	<div class="sticky top-0 z-10 bg-canvas px-4 pt-3 pb-2 md:px-6">
		<div class="mx-auto mb-2 h-1 w-10 rounded-full bg-hover"></div>

		<!-- Header row -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h2 class="text-sm font-semibold text-fg">Evaluation</h2>

				{#if displayedRun}
					<span class="text-sm text-fg-muted">
						{formatDate(displayedRun.createdAt)} · judged by {displayedRun.judgeModelName}
						{#if coverage}· {coverage}{/if}
					</span>
				{/if}

				<!-- History selector -->
				{#if historyLoading}
					<span class="text-sm text-fg-muted">Loading…</span>
				{:else if !historyLoaded}
					<Button
						variant="ghost"
						onclick={loadHistory}
						class="min-h-11"
						aria-label="Load evaluation history"
					>
						History
					</Button>
				{:else if historyRuns.length > 1}
					<select
						value={displayedRun?.id}
						onchange={(e) => (selectedRunId = e.currentTarget.value)}
						class="min-h-11 rounded-lg border border-line bg-raised px-2.5 text-sm text-fg-muted focus:outline-none focus:ring-1 focus:ring-accent-fg"
						aria-label="Select evaluation run"
					>
						{#each historyRuns as run (run.id)}
							<option value={run.id}>{formatOption(run)}</option>
						{/each}
					</select>
				{:else}
					<span class="text-sm text-fg-muted">No earlier runs</span>
				{/if}
			</div>

			<div class="flex items-center gap-1">
				{#if evaluating}
					<Button variant="ghost" onclick={cancelEvaluation} class="min-h-11">Cancel</Button>
				{:else}
					{@render judgePicker(reevaluateTrigger)}
				{/if}

				<IconButton onclick={closeDrawer} size="lg" aria-label="Close evaluation drawer">
					<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M6 18L18 6M6 6l12 12"
						/>
					</svg>
				</IconButton>
			</div>
		</div>
	</div>

	<!-- Body -->
	<div class="px-4 pb-10 md:px-6">
		{#if evaluationError}
			<div class="mb-3 rounded-lg bg-danger-surface px-3 py-2 text-xs text-danger-fg">
				{evaluationError}
			</div>
		{/if}

		{#if contextNote}
			<p class="mb-3 rounded-lg bg-surface px-3 py-2 text-xs text-fg-muted">{contextNote}</p>
		{/if}

		{#if availability.blockedReason && !evaluating}
			<div
				class="mb-3 flex flex-wrap items-center justify-between gap-x-4 rounded-lg bg-surface px-3 text-xs text-fg-muted"
			>
				<p class="py-2">{availability.blockedReason}</p>
				<button
					type="button"
					onclick={startNewChat}
					class="min-h-11 cursor-pointer font-semibold underline underline-offset-3"
				>
					New chat
				</button>
			</div>
		{/if}

		{#if evaluating}
			<div role="status" class="flex items-center justify-center gap-2 py-8 text-sm text-fg-muted">
				<svg
					class="h-4 w-4 animate-spin text-accent-fg"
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
							<h3 class="text-[28px] leading-tight font-semibold tracking-tight text-balance text-fg">
								{view.headline}
							</h3>
						{/if}
						{#if view.verdict}
							<div>
								<p class="text-sm text-fg-muted">Judge's analysis</p>
								<div class="text-base text-pretty text-fg-muted">
									<Markdown md={view.verdict} />
								</div>
							</div>
						{/if}
					</div>
					<Button
						variant="secondary"
						onclick={() => (showNotes = !showNotes)}
						aria-expanded={showNotes}
						class="min-h-11"
					>
						{showNotes ? 'Hide notes' : 'Show notes'}
					</Button>
				</div>

				{#if view.columns.some((column) => column.isSelfEvaluated)}
					<div
						class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-warning-surface py-1 pr-2 pl-4 text-sm text-warning-fg"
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
						{#if !evaluating && !disabledReason}
							{@render judgePicker(otherJudgeTrigger)}
						{/if}
					</div>
				{/if}

				<EvaluationTable {view} {showNotes} />
			</div>
		{:else}
			<p class="py-8 text-center text-sm text-fg-subtle">No evaluation yet.</p>
		{/if}
	</div>
</div>
