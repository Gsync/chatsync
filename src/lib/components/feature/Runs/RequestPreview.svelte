<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { onMount } from 'svelte';
	import TextBox from '$lib/components/feature/Datasets/TextBox.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getTestCase } from '$lib/services/datasets';
	import type { Prompt, TestCase } from '$lib/types/database';
	import { formatErrorForUi } from '$lib/utils/apiClient';
	import { buildRequest } from '$lib/utils/run';

	interface Props {
		prompt: Prompt;
		testCaseId: string;
		name: string;
		onBack: () => void;
	}

	let { prompt, testCaseId, name, onBack }: Props = $props();

	const LABEL = 'text-[13px] text-fg-muted';

	let testCase = $state.raw<TestCase | null>(null);
	let failure = $state<string | null>(null);
	let request = $derived(testCase && buildRequest(prompt, testCase));

	async function load() {
		failure = null;
		const result = await getTestCase(testCaseId);
		if (result.ok) testCase = result.data;
		else failure = formatErrorForUi(result.error);
	}

	onMount(() => {
		load();
	});

	function focus(button: HTMLButtonElement) {
		button.focus();
	}
</script>

<div class="flex items-center gap-3 border-b border-line-subtle px-4 py-2 md:px-5">
	<IconButton
		size="sm"
		class="h-11 w-11 shrink-0 md:h-9 md:w-9"
		onclick={onBack}
		title="Back to test cases"
		aria-label="Back to test cases"
		{@attach focus}
	>
		<ArrowLeft class="h-4 w-4" />
	</IconButton>
	<h3 class="min-w-0 font-semibold wrap-anywhere text-fg">Preview: {name}</h3>
</div>

<div class="flex flex-col gap-5 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:p-5">
	{#if failure}
		<div role="alert" class="flex items-center gap-3 text-danger-fg">
			{failure}
			<Button variant="secondary" size="sm" onclick={load}>Try again</Button>
		</div>
	{:else if !request}
		<p role="status" class="text-fg-muted">Loading preview...</p>
	{:else if !request.ok}
		<p role="alert" class="text-danger-fg">{request.message}</p>
	{:else}
		<div class="flex flex-col gap-1.5">
			<span class={LABEL}>System prompt</span>
			{#if request.systemPrompt}
				<TextBox label="System prompt" isTall>{request.systemPrompt}</TextBox>
			{:else}
				<p class="text-fg-muted">No system prompt is sent.</p>
			{/if}
		</div>
		<div class="flex flex-col gap-1.5">
			<span class={LABEL}>User message</span>
			<TextBox label="User message" isTall>{request.userMessage}</TextBox>
		</div>
	{/if}
</div>
