<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import PromptDialog from '$lib/components/feature/Prompts/PromptDialog.svelte';
	import Banner from '$lib/components/ui/Banner.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import { getRun, getRunOptions, startRun } from '$lib/services/runs';
	import { getAvailableModels, getModelsLoaded } from '$lib/state/chatStore.svelte';
	import { saveTestCaseValues } from '$lib/state/datasets.svelte';
	import type { Dataset, Project, Prompt, TestCaseSummary } from '$lib/types/database';
	import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';
	import { formatErrorForUi, type ApiClientError, type ApiResult } from '$lib/utils/apiClient';
	import { isOutOfDate } from '$lib/utils/dataset';
	import { EMPTY_PROMPT, type PromptDraft } from '$lib/utils/prompt';
	import type { RunChanges } from '$lib/utils/run';
	import {
		createRunSetup,
		findMissingStep,
		findOptionChanges,
		findPrompt,
		getAdditions,
		keepFilled,
		refreshRunSetup,
		selectTestCases,
		setAddition,
		setTicked,
		takeSavedTestCase,
		toSentTestCases,
		toVersion,
		withAdditions,
		type ActiveRun,
		type RunOptions,
		type RunSetup
	} from '$lib/utils/runSetup';
	import type { Addition } from '$lib/utils/testCaseInputs';
	import RequestPreview from './RequestPreview.svelte';
	import RunSettings from './RunSettings.svelte';
	import TestCaseChoice from './TestCaseChoice.svelte';

	const ACTIVE_CHECK_MS = 3_000;

	type Refusal =
		| { reason: 'changed'; changes: RunChanges }
		| { reason: 'active'; activeRun: ActiveRun | null };

	interface Props {
		project: Project;
		dataset: Dataset;
		onClose: () => void;
	}

	let { project, dataset, onClose }: Props = $props();

	let options = $state.raw<RunOptions | null>(null);
	let setup = $state.raw<RunSetup | null>(null);
	let hasLoadFailed = $state(false);
	let previewId = $state<string | null>(null);
	let isStarting = $state(false);
	let isSaving = $state(false);
	// The notice can also only list values that a save removed.
	let wasRefused = $state(false);
	let error = $state<string | null>(null);
	let promptDraft = $state.raw<PromptDraft | null>(null);
	let promptDialog = $state<ReturnType<typeof PromptDialog>>();

	let models = $derived(getAvailableModels());
	let prompt = $derived(options && setup ? findPrompt(setup, options) : null);
	let model = $derived(models.find(({ id }) => id === setup?.modelId));
	let selection = $derived(
		options && setup ? selectTestCases(setup, options) : { fitting: [], chosen: [] }
	);
	let missing = $derived(
		options && setup
			? findMissingStep(setup, { options, modelIds: models.map(({ id }) => id) })
			: null
	);
	let completedCases = $derived.by(() => {
		if (!options || !setup) return [];
		const current = setup;
		return options.testCases.map((item) => withAdditions(item, getAdditions(current, item.id)));
	});
	let previewed = $derived(options?.testCases.find(({ id }) => id === previewId));
	// Until then, nothing asks the user to choose.
	let canChoose = $derived(
		getModelsLoaded() && models.length > 0 && (options?.prompts.length ?? 0) > 0
	);
	let activeRun = $derived(options?.activeRun);

	async function loadOptions(): Promise<ApiResult<RunOptions>> {
		const result = await getRunOptions(dataset.id);
		if (!result.ok) return result;
		const prompts = [...result.data.prompts].sort((a, b) => a.name.localeCompare(b.name));
		return { ...result, data: { ...result.data, prompts } };
	}

	async function load() {
		hasLoadFailed = false;
		const result = await loadOptions();
		if (!result.ok) {
			hasLoadFailed = true;
			return;
		}
		options = result.data;
		setup = createRunSetup(result.data);
	}

	onMount(() => {
		load();
	});

	async function checkActiveRun(id: string) {
		const result = await getRun(id);
		const hasEnded = result.ok ? result.data.status !== 'running' : result.error.status === 404;
		if (hasEnded && options?.activeRun?.id === id) options = { ...options, activeRun: null };
	}

	$effect(() => {
		const id = activeRun?.id;
		if (!id) return;
		const timer = setInterval(() => checkActiveRun(id), ACTIVE_CHECK_MS);
		return () => clearInterval(timer);
	});

	function change(part: Partial<RunSetup>) {
		if (setup) setup = { ...setup, ...part };
	}

	export function hasUnsavedPrompt(): boolean {
		return promptDialog?.hasUnsavedWork() ?? false;
	}

	function createPrompt() {
		promptDraft = {
			title: 'New prompt',
			projectId: project.id,
			target: null,
			values: EMPTY_PROMPT,
			isCopied: false
		};
	}

	async function takeCreatedPrompt(created: Prompt) {
		if (!options) return;
		options = { ...options, prompts: [...options.prompts, created] };
		change({ promptId: created.id });
		await tick();
		// The button that opened the dialog is gone. Waits a frame, because the closing dialog moves the
		// focus too.
		requestAnimationFrame(() => document.getElementById('run-prompt')?.focus());
	}

	function tickTestCases(ids: string[], isTicked: boolean) {
		if (setup) setup = setTicked(setup, ids, isTicked);
	}

	function changeAddition(testCaseId: string, name: string, addition: Addition | null) {
		if (setup) setup = setAddition(setup, { testCaseId, name, addition });
	}

	async function closePreview() {
		const id = previewId;
		previewId = null;
		await tick();
		document.getElementById(`preview-${id}`)?.focus();
	}

	// Escape goes back to the list before it closes the dialog.
	export function takeEscape(event: KeyboardEvent): void {
		if (!previewed) return;
		event.preventDefault();
		closePreview();
	}

	// These messages are written for the user, so they are shown without a request ID.
	function describe(failure: ApiClientError): string {
		const isExpected = [400, 404, 409].some((status) => failure.status === status);
		return isExpected ? failure.message : formatErrorForUi(failure);
	}

	// Only a refused start says what changed. Otherwise the changes are found here. Returns an error
	// message, or null.
	async function refreshOptions(known?: RunChanges): Promise<string | null> {
		const result = await loadOptions();
		if (!result.ok) return describe(result.error);
		if (!options || !setup || !prompt) return null;
		const versions = { before: options, after: result.data };
		const changes = known ?? findOptionChanges(prompt, versions);
		setup = refreshRunSetup(setup, { ...versions, changes });
		options = result.data;
		wasRefused = false;
		return null;
	}

	async function takeChanges(known?: RunChanges) {
		previewId = null;
		const failure = await refreshOptions(known);
		if (failure) error = failure;
		else wasRefused = true;
	}

	function takeActiveRun(active: ActiveRun | null) {
		if (!active) error = 'Another run has just ended. Try again.';
		if (options) options = { ...options, activeRun: active };
	}

	async function takeRefusal(failure: ApiClientError) {
		const refusal = failure.status === 409 ? (failure.details as Refusal | undefined) : undefined;
		if (refusal?.reason === 'changed') await takeChanges(refusal.changes);
		else if (refusal?.reason === 'active') takeActiveRun(refusal.activeRun);
		else error = describe(failure);
	}

	// The user can choose another prompt before the save finishes.
	function takeSaved(saved: TestCaseSummary, promptId: string) {
		showToast('Test case updated', 'success');
		if (!options || !setup) return;
		const next = takeSavedTestCase({ ...setup, promptId }, { options, saved });
		setup = { ...next.setup, promptId: setup.promptId };
		options = next.options;
		wasRefused = false;
	}

	async function takeSaveFailure(failure: ApiClientError) {
		if (failure.status !== 404 && !isOutOfDate(failure.details)) {
			error = describe(failure);
			return;
		}
		if (previewed) await closePreview();
		await takeChanges();
	}

	async function saveValues(testCase: TestCaseSummary) {
		if (isSaving || isStarting || !setup) return;
		isSaving = true;
		error = null;
		const { promptId } = setup;
		const { updatedAt } = toVersion(testCase);
		const values = keepFilled(getAdditions(setup, testCase.id));
		const result = await saveTestCaseValues(testCase, { updatedAt, values });
		if (result.ok) takeSaved(result.data, promptId);
		else await takeSaveFailure(result.error);
		isSaving = false;
	}

	async function start() {
		if (isStarting || isSaving || !options || !setup || missing || !prompt || !model || activeRun)
			return;
		isStarting = true;
		error = null;
		setup = { ...setup, notice: [] };
		const result = await startRun({
			datasetId: dataset.id,
			prompt: toVersion(prompt),
			modelId: model.id,
			modelName: model.name,
			temperature: setup.temperature,
			testCases: toSentTestCases(setup, options)
		});
		if (result.ok) {
			const params = { projectId: project.id, runId: result.data.id };
			await goto(resolve('/projects/[projectId]/runs/[runId]', params));
			return;
		}
		await takeRefusal(result.error);
		isStarting = false;
	}
</script>

{#if activeRun}
	<Banner tone="warning">
		<span class="min-w-0 wrap-anywhere">
			Another run is active: <b>{activeRun.promptName}</b> on
			<b>{activeRun.datasetName}</b>{#if activeRun.projectId !== project.id}, in the project <b
					>{activeRun.projectName}</b
				>{/if}. Wait until it ends, or stop it.
		</span>
		<a
			href={resolve('/projects/[projectId]/runs/[runId]', {
				projectId: activeRun.projectId,
				runId: activeRun.id
			})}
			class="font-medium underline"
		>
			Open run
		</a>
	</Banner>
{:else if setup && setup.notice.length > 0}
	<Banner tone="warning">
		<div role="alert" class="min-w-0 wrap-anywhere">
			{#if wasRefused}
				Nothing was sent or saved, because something changed while this dialog was open. It now uses
				the current version.
			{/if}
			<ul class="list-disc pl-5">
				{#each setup.notice as line, index (index)}
					<li>{line}</li>
				{/each}
			</ul>
		</div>
	</Banner>
{/if}
{#if error}
	<Banner tone="danger">
		<span class="min-w-0 wrap-anywhere">{error}</span>
	</Banner>
{/if}

<!-- On a phone both parts scroll together. -->
<div class="min-h-0 flex-1 overflow-y-auto text-sm md:flex md:overflow-hidden">
	{#if options && setup}
		<div
			class="flex-col gap-4.5 border-b border-line-subtle p-4 md:flex md:w-85 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0 md:px-6 md:py-5 {previewed
				? 'hidden'
				: 'flex'}"
		>
			<RunSettings
				projectId={project.id}
				prompts={options.prompts}
				{prompt}
				testCases={completedCases}
				chosen={selection.chosen}
				{setup}
				onChange={change}
				onCreatePrompt={createPrompt}
			/>
		</div>
		<div class="md:flex md:min-w-0 md:flex-1 md:flex-col">
			{#if previewed && prompt}
				{@const testCase = previewed}
				<!-- Keyed by version too, so a saved test case loads again. -->
				{#key `${testCase.id} ${toVersion(testCase).updatedAt}`}
					<RequestPreview
						{prompt}
						{testCase}
						additions={getAdditions(setup, testCase.id)}
						{isSaving}
						canSave={!isSaving && !isStarting}
						onAdd={(name, addition) => changeAddition(testCase.id, name, addition)}
						onSave={() => saveValues(testCase)}
						onBack={closePreview}
						onOutdated={refreshOptions}
					/>
				{/key}
			{:else}
				<TestCaseChoice
					testCases={options.testCases}
					{prompt}
					{setup}
					chosen={selection.chosen}
					onTick={tickTestCases}
					onPreview={(id) => (previewId = id)}
				/>
			{/if}
		</div>
	{:else if hasLoadFailed}
		<div role="alert" class="flex items-center gap-3 px-5 py-6 text-danger-fg">
			Couldn't load test cases.
			<Button variant="secondary" size="sm" onclick={load}>Try again</Button>
		</div>
	{:else}
		<p role="status" class="px-5 py-6 text-fg-muted">Loading test cases...</p>
	{/if}
</div>

<div
	class="flex flex-wrap items-center gap-3 border-t border-line-subtle px-4 py-3 text-sm md:px-6 md:py-3.5"
>
	<p role="status" class="min-w-0 basis-full wrap-anywhere text-fg md:flex-1 md:basis-0">
		{#if canChoose && missing}
			<span class="text-fg-muted">{missing}</span>
		{:else if canChoose && model}
			<b>{selection.chosen.length} {selection.chosen.length === 1 ? 'request' : 'requests'}</b> to
			<b>{model.name}</b> ({PROVIDER_DISPLAY_NAMES[model.provider]})
		{/if}
	</p>
	<Button variant="secondary" class="h-11 flex-1 md:h-10 md:flex-none" onclick={onClose}>
		Cancel
	</Button>
	<Button
		class="h-11 flex-1 md:h-10 md:flex-none"
		onclick={start}
		disabled={!canChoose || missing !== null || Boolean(activeRun) || isStarting || isSaving}
	>
		Start run
	</Button>
</div>

<PromptDialog
	bind:this={promptDialog}
	draft={promptDraft}
	onSaved={takeCreatedPrompt}
	onClose={() => (promptDraft = null)}
/>
