<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getTestCase } from '$lib/services/datasets';
	import type { TestCase, TestCaseSummary } from '$lib/types/database';
	import { getBlocksText } from '$lib/utils/testCaseInputs';
	import { findVariables, getValue, splitAtVariables } from '$lib/utils/variables';
	import TextBox from './TextBox.svelte';

	interface Props {
		testCase: TestCaseSummary;
		isCovering: boolean;
		onClose: () => void;
		onOpenInPlayground: (testCase: TestCase, button: HTMLElement) => void;
	}

	let { testCase, isCovering, onClose, onOpenInPlayground }: Props = $props();

	const SECTION = 'flex flex-col gap-3 border-t border-line-subtle pt-5';
	const LABEL = 'text-[13px] text-fg-muted';

	// Only the values, prompt and reply are read from this. The name and note come from the list, so an
	// edit shows at once.
	let full = $state.raw<TestCase | null>(null);
	let hasFailed = $state(false);
	let original = $derived(full?.originalExchange);
	let reply = $derived(original ? getBlocksText(original.reply) : '');

	async function load() {
		hasFailed = false;
		const result = await getTestCase(testCase.id);
		if (result.ok) full = result.data;
		else hasFailed = true;
	}

	onMount(load);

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
				<h3 class="font-semibold text-fg">Values</h3>
				{#each findVariables(full.template ?? '') as name (name)}
					<div class="flex flex-col gap-1.5">
						<span class="font-mono text-xs wrap-anywhere text-fg-muted">{name}</span>
						<TextBox label={name}>{getValue(full.variableValues, name)}</TextBox>
					</div>
				{/each}
			</section>

			{#if original}
				<section class={SECTION}>
					<h3 class="font-semibold text-fg">Original prompt</h3>
					<div class="flex flex-col gap-1.5">
						<span class={LABEL}>System prompt</span>
						{#if original.systemPrompt}
							<TextBox label="System prompt">{original.systemPrompt}</TextBox>
						{:else}
							<p class="text-fg-muted">No system prompt was sent.</p>
						{/if}
					</div>
					<div class="flex flex-col gap-1.5">
						<span class={LABEL}>User message</span>
						<TextBox label="User message"
							>{#each splitAtVariables(original.template ?? '') as part, index (index)}{#if part.isVariable}<code
										class="rounded bg-raised box-decoration-clone px-1 py-px text-[0.93em]"
										>{part.text}</code
									>{:else}{part.text}{/if}{/each}</TextBox
						>
					</div>
					<p class="flex justify-between gap-4">
						<span class={LABEL}>Requested temperature</span>
						<span class={original.temperature === null ? 'text-fg-muted' : 'text-fg'}>
							{original.temperature ?? 'Not set'}
						</span>
					</p>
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
				class="h-11 w-full md:h-9 md:w-auto"
			>
				Open in Playground
			</Button>
		</footer>
	{/if}
</aside>
