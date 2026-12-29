<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import X from '@lucide/svelte/icons/x';
	import { tick, untrack } from 'svelte';
	import TextBox from '$lib/components/feature/Datasets/TextBox.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getResult } from '$lib/services/runs';
	import type { ResultSummary, RunDetails, RunResult } from '$lib/types/database';
	import { getBlocksText } from '$lib/utils/testCaseInputs';
	import { findVariables, getValue } from '$lib/utils/variables';
	import NewReply from './NewReply.svelte';
	import PromptTexts from './PromptTexts.svelte';

	interface Props {
		runId: string;
		result: ResultSummary;
		run: RunDetails;
		previous: ResultSummary | undefined;
		next: ResultSummary | undefined;
		isCovering: boolean;
		onOpenInPlayground: (result: RunResult, button: HTMLElement) => void;
		onStep: (id: string) => void;
		onClose: () => void;
	}

	let {
		runId,
		result,
		run,
		previous,
		next,
		isCovering,
		onOpenInPlayground,
		onStep,
		onClose
	}: Props = $props();

	const HEADING = 'font-semibold text-fg';
	const SECTION = 'flex flex-col gap-3 border-t border-line-subtle pt-5';
	const COLUMNS =
		'grid grid-cols-1 gap-5 border-t border-line-subtle pt-5 min-[68.75rem]:grid-cols-2';

	let loaded = $state.raw<RunResult | null>(null);
	let hasFailed = $state(false);
	let latestRequest: symbol | null = null;
	// The old texts stay while the same result loads again, which keeps the scroll position.
	let texts = $derived(loaded?.id === result.id ? loaded : null);
	let original = $derived(texts?.originalExchange);
	let originalReply = $derived(original ? getBlocksText(original.reply) : '');
	let sentNames = $derived(findVariables(texts?.template ?? ''));
	// A new status means new texts, such as the reply of a result that has finished.
	let loadKey = $derived(`${result.id} ${result.status}`);
	let title = $state<HTMLElement>();

	async function load() {
		const request = Symbol();
		latestRequest = request;
		hasFailed = false;
		const response = await getResult(runId, result.id);
		if (latestRequest !== request) return;
		if (response.ok) loaded = response.data;
		else hasFailed = true;
	}

	$effect(() => {
		if (loadKey) untrack(load);
	});

	// A panel that covers the table takes the keyboard with it.
	function focusIfCovering(button: HTMLButtonElement) {
		if (isCovering) button.focus();
	}

	async function step(id: string, button: HTMLButtonElement) {
		onStep(id);
		await tick();
		// A button that is now disabled can't keep the focus.
		if (button.disabled) title?.focus();
	}
</script>

<aside
	aria-label={result.name}
	class="absolute inset-0 z-20 flex flex-col bg-surface text-sm xl:static xl:min-w-0 xl:flex-1"
>
	<div class="flex items-center gap-1 py-2.5 pr-2.5 pl-4 md:pl-6">
		<h2 bind:this={title} tabindex="-1" class="min-w-0 flex-1 wrap-anywhere {HEADING}">
			{result.name}
		</h2>
		<IconButton
			onclick={(event) => previous && step(previous.id, event.currentTarget)}
			disabled={!previous}
			title="Previous result"
			aria-label="Previous result"
		>
			<ChevronLeft class="h-4 w-4" />
		</IconButton>
		<IconButton
			onclick={(event) => next && step(next.id, event.currentTarget)}
			disabled={!next}
			title="Next result"
			aria-label="Next result"
		>
			<ChevronRight class="h-4 w-4" />
		</IconButton>
		<IconButton onclick={onClose} aria-label="Close result" {@attach focusIfCovering}>
			<X class="h-4 w-4" />
		</IconButton>
	</div>

	<!-- Keyed, so each result opens at its top. -->
	{#key result.id}
		<div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-1 pb-6 md:px-6">
			{#if hasFailed}
				<div
					role="alert"
					class="flex items-center justify-between gap-3 rounded-lg bg-danger-surface px-3 py-2 text-danger-fg"
				>
					Couldn't load this result.
					<Button variant="secondary" size="sm" onclick={load}>Try again</Button>
				</div>
			{:else if !texts}
				<p role="status" class="text-fg-muted">Loading result...</p>
			{/if}

			{#if texts}
				<section class="flex flex-col gap-3">
					<h3 class={HEADING}>Note</h3>
					{#if texts.note}
						<!-- Focusable, so the keyboard can scroll a long note. -->
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<p
							tabindex="0"
							class="max-h-60 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-fg"
						>
							{texts.note}
						</p>
					{:else}
						<p class="text-fg-muted">No note</p>
					{/if}
				</section>

				<div class={COLUMNS}>
					<section class="flex min-w-0 flex-col gap-3">
						<h3 class="flex flex-wrap items-baseline gap-x-2 {HEADING}">
							New reply
							<span class="font-normal wrap-anywhere text-fg-muted">{run.modelName}</span>
						</h3>
						<NewReply result={texts} />
					</section>
					{#if original}
						<section class="flex min-w-0 flex-col gap-3">
							<h3 class="flex flex-wrap items-baseline gap-x-2 {HEADING}">
								Original reply
								<span class="font-normal wrap-anywhere text-fg-muted">{original.modelName}</span>
							</h3>
							{#if original.finishReason === 'length'}
								<p class="text-[13px] text-warning-fg">Reply was cut off</p>
							{/if}
							<TextBox label="Original reply" isTall>{originalReply}</TextBox>
						</section>
					{/if}
				</div>

				<section class={SECTION}>
					<h3 class={HEADING}>Values</h3>
					{#each findVariables(original?.template ?? '') as name (name)}
						<div class="flex flex-col gap-1.5">
							<span class="font-mono text-xs wrap-anywhere text-fg-muted">{name}</span>
							{#if !sentNames.includes(name)}
								<span class="text-[13px] text-warning-fg">Not used by this prompt, so not sent</span
								>
							{/if}
							<TextBox label={name}>{getValue(texts.variableValues, name)}</TextBox>
						</div>
					{/each}
				</section>

				<div class={COLUMNS}>
					<section class="flex min-w-0 flex-col gap-3">
						<h3 class="flex items-baseline gap-2 {HEADING}">
							{texts.startedAt ? 'Request sent' : 'Request'}
							{#if !texts.startedAt}
								<span class="font-normal text-fg-muted">Not sent</span>
							{/if}
						</h3>
						<PromptTexts
							systemPrompt={texts.systemPrompt}
							template={texts.template}
							temperature={run.temperature}
						>
							<div class="flex flex-col gap-1.5">
								<span class="text-[13px] text-fg-muted">User message</span>
								<TextBox label="User message">{texts.userMessage}</TextBox>
							</div>
						</PromptTexts>
					</section>
					{#if original}
						<section class="flex min-w-0 flex-col gap-3">
							<h3 class={HEADING}>Original prompt</h3>
							<PromptTexts
								prefix="Original: "
								systemPrompt={original.systemPrompt}
								template={original.template}
								temperature={original.temperature}
							/>
						</section>
					{/if}
				</div>
			{/if}
		</div>
	{/key}

	{#if texts}
		{@const shown = texts}
		<footer class="flex shrink-0 justify-end border-t border-line-subtle px-4 py-3 md:px-6">
			<Button
				onclick={(event) => onOpenInPlayground(shown, event.currentTarget)}
				class="h-11 w-full md:h-9 md:w-auto"
			>
				Open in Playground
			</Button>
		</footer>
	{/if}
</aside>
