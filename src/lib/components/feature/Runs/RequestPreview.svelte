<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { onMount } from 'svelte';
	import InputTexts from '$lib/components/feature/Datasets/InputTexts.svelte';
	import TextBox from '$lib/components/feature/Datasets/TextBox.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getTestCase } from '$lib/services/datasets';
	import type { Prompt, TestCase, TestCaseSummary } from '$lib/types/database';
	import { formatErrorForUi } from '$lib/utils/apiClient';
	import { buildRequest, resolveAdditions, usesTestCase, type BuiltRequest } from '$lib/utils/run';
	import { explainMisfit, findUnusedNames, keepFilled, toVersion } from '$lib/utils/runSetup';
	import type { Addition, Additions } from '$lib/utils/testCaseInputs';
	import { findMissingValues } from '$lib/utils/variables';
	import MissingValues from './MissingValues.svelte';

	interface Props {
		prompt: Prompt;
		testCase: TestCaseSummary;
		// Values for this run only.
		additions: Additions;
		isSaving: boolean;
		canSave: boolean;
		// Null removes it.
		onAdd: (name: string, addition: Addition | null) => void;
		onSave: () => void;
		onBack: () => void;
		// The test case was changed since the dialog loaded it. Returns an error message, or null.
		onOutdated: () => Promise<string | null>;
	}

	let { prompt, testCase, additions, isSaving, canSave, onAdd, onSave, onBack, onOutdated }: Props =
		$props();

	const LABEL = 'text-[13px] text-fg-muted';

	let loaded = $state.raw<TestCase | null>(null);
	let failure = $state<string | null>(null);
	let filled = $derived(keepFilled(additions));
	let template = $derived(prompt.userMessage || loaded?.template || '');
	// Those of the saved test case, so a field stays while the user types in it.
	let lackedNames = $derived(
		loaded ? findMissingValues({ template, values: loaded.variableValues }) : []
	);
	let missingNames = $derived(lackedNames.filter((name) => !Object.hasOwn(filled, name)));
	let request = $derived(loaded && build(loaded));
	let problem = $derived(request && !request.ok ? describeProblem(request.message) : null);
	let unusedNames = $derived(findUnusedNames(prompt, testCase, filled));

	// The same steps as on the server.
	function build(saved: TestCase): BuiltRequest {
		const resolved = resolveAdditions(prompt, saved, filled);
		if (!resolved.ok) return resolved;
		return buildRequest(prompt, { ...saved, variableValues: resolved.values });
	}

	function describeProblem(message: string): string {
		if (!usesTestCase(prompt)) return explainMisfit(prompt, [testCase]) ?? message;
		if (missingNames.length === 0) return message;
		return `Missing ${missingNames.length === 1 ? 'value' : 'values'}: ${missingNames.join(', ')}`;
	}

	async function load() {
		failure = null;
		const result = await getTestCase(testCase.id);
		if (!result.ok) {
			failure = formatErrorForUi(result.error);
			return;
		}
		if (toVersion(result.data).updatedAt === toVersion(testCase).updatedAt) loaded = result.data;
		// The new version opens a new preview, so this one stays empty.
		else failure = await onOutdated();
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
	<h3 class="min-w-0 font-semibold wrap-anywhere text-fg">Preview: {testCase.name}</h3>
</div>

<div class="flex flex-col gap-5 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:p-5">
	{#if failure}
		<div role="alert" class="flex items-center gap-3 text-danger-fg">
			{failure}
			<Button variant="secondary" size="sm" onclick={load}>Try again</Button>
		</div>
	{:else if !request}
		<p role="status" class="text-fg-muted">Loading preview...</p>
	{:else}
		{#if loaded && lackedNames.length > 0}
			<MissingValues
				names={lackedNames}
				inputs={loaded}
				{additions}
				{isSaving}
				{canSave}
				{onAdd}
				{onSave}
			/>
		{/if}
		<p role="status" class="wrap-anywhere text-warning-fg empty:hidden">{problem}</p>
		<div class="flex flex-col gap-1.5">
			<span class={LABEL}>System prompt</span>
			{#if prompt.systemPrompt}
				<TextBox label="System prompt" isTall>{prompt.systemPrompt}</TextBox>
			{:else}
				<p class="text-fg-muted">No system prompt is sent.</p>
			{/if}
		</div>
		{#if request.ok}
			<div class="flex flex-col gap-1.5">
				<span class={LABEL}>User message</span>
				<TextBox label="User message" isTall>{request.userMessage}</TextBox>
			</div>
		{:else if template}
			<InputTexts prefix="" inputs={{ plainText: null, template, variableValues: {} }} />
		{/if}
		{#if unusedNames.length > 0}
			<p class="text-[13px] wrap-anywhere text-fg-muted">
				Not used, so not sent: {unusedNames.join(', ')}
			</p>
		{/if}
	{/if}
</div>
