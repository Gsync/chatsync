<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { untrack } from 'svelte';
	import PromptTexts from '$lib/components/feature/Runs/PromptTexts.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getTestCase } from '$lib/services/datasets';
	import type { TestCase, TestCaseSummary } from '$lib/types/database';
	import { getBlocksText, haveInputsChanged } from '$lib/utils/testCaseInputs';
	import InputTexts from './InputTexts.svelte';
	import TextBox from './TextBox.svelte';

	interface Props {
		testCase: TestCaseSummary;
		isCovering: boolean;
		onClose: () => void;
		onOpenInPlayground: (testCase: TestCase, button: HTMLElement) => void;
	}

	let { testCase, isCovering, onClose, onOpenInPlayground }: Props = $props();

	const SECTION = 'flex flex-col gap-3 border-t border-line-subtle pt-5';

	// Only the inputs, prompt and reply are read from this. The name and note come from the list, so an
	// edit shows at once.
	let full = $state.raw<TestCase | null>(null);
	let hasFailed = $state(false);
	let latestRequest: symbol | null = null;
	let original = $derived(full?.originalExchange);
	let reply = $derived(original ? getBlocksText(original.reply) : '');

	// An edit gives the test case a new date. The old texts stay until the new ones arrive, which keeps
	// the scroll position.
	let loadKey = $derived(`${testCase.id} ${testCase.updatedAt}`);
	let loadedKey = $state('');

	async function load() {
		const request = Symbol();
		latestRequest = request;
		hasFailed = false;
		const key = loadKey;
		const result = await getTestCase(testCase.id);
		if (latestRequest !== request) return;
		full = result.ok ? result.data : null;
		hasFailed = !result.ok;
		loadedKey = key;
	}

	$effect(() => {
		if (loadKey) untrack(load);
	});

	// A panel that covers the table takes the keyboard with it.
	function focusIfCovering(button: HTMLButtonElement) {
		if (isCovering) button.focus();
	}
</script>

<aside
	aria-label={testCase.name}
	class="absolute inset-y-0 right-0 z-10 flex w-full flex-col border-line bg-surface text-sm shadow-[-12px_0_32px_rgb(0_0_0/0.5)] md:w-120 md:border-l min-[68.75rem]:static min-[68.75rem]:shrink-0 min-[68.75rem]:shadow-none"
>
	<div class="flex items-center gap-1 py-2.5 pr-2.5 pl-5">
		<h2 class="min-w-0 flex-1 font-semibold wrap-anywhere text-fg">{testCase.name}</h2>
		<IconButton onclick={onClose} aria-label="Close panel" {@attach focusIfCovering}>
			<X class="h-4 w-4" />
		</IconButton>
	</div>

	<div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pt-1 pb-6">
		{#if hasFailed}
			<div
				role="alert"
				class="flex items-center justify-between gap-3 rounded-lg bg-danger-surface px-3 py-2 text-danger-fg"
			>
				Couldn't load this test case.
				<Button variant="secondary" size="sm" onclick={load}>Try again</Button>
			</div>
		{:else if !full}
			<p role="status" class="text-fg-muted">Loading test case...</p>
		{:else}
			<section class="flex flex-col gap-3">
				<h3 class="font-semibold text-fg">Note</h3>
				{#if testCase.note}
					<!-- Focusable, so the keyboard can scroll a long note. -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<p
						tabindex="0"
						class="max-h-60 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-fg"
					>
						{testCase.note}
					</p>
				{:else}
					<p class="text-fg-muted">No note</p>
				{/if}
			</section>

			<section class={SECTION}>
				<h3 class="font-semibold text-fg">Current inputs</h3>
				<InputTexts prefix="" inputs={full} />
			</section>

			{#if original}
				<section class={SECTION}>
					<h3 class="flex flex-wrap items-baseline gap-x-2 font-semibold text-fg">
						Original exchange
						{#if haveInputsChanged(full, original)}
							<span class="font-normal text-warning-fg">Inputs have changed since this reply</span>
						{/if}
					</h3>
					<PromptTexts
						prefix="Original: "
						systemPrompt={original.systemPrompt}
						temperature={original.temperature}
					>
						<InputTexts prefix="Original: " inputs={original} />
					</PromptTexts>
				</section>

				<section class={SECTION}>
					<h3 class="flex flex-wrap items-baseline gap-x-2 font-semibold text-fg">
						Original reply
						<span class="font-normal wrap-anywhere text-fg-muted">{original.modelName}</span>
					</h3>
					{#if original.finishReason === 'length'}
						<p class="text-[13px] text-warning-fg">Reply was cut off</p>
					{/if}
					<TextBox label="Original reply">{reply}</TextBox>
				</section>
			{/if}
		{/if}
	</div>

	{#if full}
		{@const loaded = full}
		<footer class="flex shrink-0 justify-end border-t border-line-subtle px-5 py-3">
			<Button
				onclick={(event) => onOpenInPlayground(loaded, event.currentTarget)}
				disabled={loadedKey !== loadKey}
				class="h-11 w-full md:h-9 md:w-auto"
			>
				Open in Playground
			</Button>
		</footer>
	{/if}
</aside>
