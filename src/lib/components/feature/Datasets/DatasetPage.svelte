<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { onMount, tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { focusPlayground } from '$lib/components/feature/Chat/focusPlayground';
	import RunDialog from '$lib/components/feature/Runs/RunDialog.svelte';
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import { requestScenario } from '$lib/state/chatStore.svelte';
	import {
		getDatasets,
		getDatasetsStatus,
		getTestCases,
		getTestCasesStatus,
		loadDatasets,
		loadTestCases,
		removeTestCase
	} from '$lib/state/datasets.svelte';
	import { getPrompts, getPromptsStatus } from '$lib/state/prompts.svelte';
	import type { OriginalExchange, Project, TestCase, TestCaseSummary } from '$lib/types/database';
	import { formatErrorForUi } from '$lib/utils/apiClient';
	import { DEFAULT_SYSTEM_PROMPT } from '$lib/utils/chatSettings';
	import { RUNS_KEEP_COPIES } from '$lib/utils/dataset';
	import type { ReferenceReply } from '$lib/utils/scenario';
	import { getBlocksText } from '$lib/utils/testCaseInputs';
	import TestCaseDialog from './TestCaseDialog.svelte';
	import TestCasePanel from './TestCasePanel.svelte';

	// For a test case made by hand, which has no original exchange.
	const NEW_CHAT_SETTINGS = {
		systemPrompt: DEFAULT_SYSTEM_PROMPT,
		temperature: null,
		modelId: null,
		modelName: null
	};
	const HEADING =
		'sticky top-0 z-10 bg-canvas px-3 pt-6 pb-2 font-normal shadow-[inset_0_-1px_0_var(--color-line-subtle)]';
	// Above the name's button, which covers the row.
	const ROW_BUTTON = 'relative z-1 h-11 w-11 md:h-8 md:w-8';

	let { project, datasetId }: { project: Project; datasetId: string } = $props();

	// 68.75rem is 1100px. Tailwind orders a rem breakpoint against md by size, but not a px one.
	const isWide = new MediaQuery('min-width: 68.75rem');

	let dataset = $derived(getDatasets().find(({ id }) => id === datasetId));
	let datasetsStatus = $derived(getDatasetsStatus());
	let testCases = $derived(getTestCases());
	let status = $derived(getTestCasesStatus());
	let openId = $state<string | null>(null);
	let openTestCase = $derived(testCases.find(({ id }) => id === openId));
	let isCovering = $derived(openTestCase !== undefined && !isWide.current);
	let rowButton: HTMLElement | undefined;
	// Without a test case, the dialog adds one.
	let dialogTarget = $state.raw<{ testCase: TestCaseSummary | null } | null>(null);
	let addButton: HTMLElement | undefined;
	let deleting = $state.raw<TestCaseSummary | null>(null);
	let deleteError = $state<string | null>(null);
	let isDeleteRunning = $state(false);
	let isRunDialogOpen = $state(false);
	let mainElement = $state<HTMLElement>();
	// Set when the button that opened a dialog is gone, such as the one of a deleted test case.
	let returnFocusTo = $state<HTMLElement>();

	let parent = $derived({
		label: 'Datasets',
		href: resolve('/projects/[projectId]/datasets', { projectId: project.id })
	});

	onMount(() => {
		loadTestCases(datasetId);
	});

	async function closePanel() {
		openId = null;
		// An inert button can't take focus, so wait until the table is uncovered.
		await tick();
		rowButton?.focus();
	}

	function toggle(id: string, button: HTMLElement) {
		rowButton = button;
		openId = openId === id ? null : id;
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape' && openTestCase) closePanel();
	}

	async function showPlayground() {
		await goto(resolve('/projects/[projectId]', { projectId: project.id }));
		focusPlayground();
	}

	// With its own inputs, because the test case's can have changed since.
	function toReference(original: OriginalExchange): ReferenceReply {
		return {
			title: 'Original reply',
			modelName: original.modelName,
			reply: getBlocksText(original.reply),
			isCut: original.finishReason === 'length',
			inputs: original
		};
	}

	// The names come from the lists, so an edit made here shows in the Playground.
	function openInPlayground(testCase: TestCase, button: HTMLElement) {
		const { id, plainText, template, variableValues, originalExchange } = testCase;
		if (!dataset || !openTestCase) return;
		const { systemPrompt, temperature, modelId, modelName } = originalExchange ?? NEW_CHAT_SETTINGS;
		requestScenario(
			{
				scenario: {
					systemPrompt,
					template: template ?? plainText ?? '',
					isPlainText: plainText !== null,
					values: variableValues,
					temperature,
					modelId,
					modelName
				},
				label: { name: openTestCase.name, datasetName: dataset.name },
				prompts: getPromptsStatus() === 'ready' ? getPrompts() : null,
				testCase: {
					id,
					datasetId,
					updatedAt: new Date(testCase.updatedAt).toISOString(),
					values: variableValues
				},
				reference: originalExchange ? toReference(originalExchange) : undefined
			},
			{ onStart: showPlayground, focusOnCancel: button }
		);
	}

	// The empty page has a second button, which is gone after the first test case is added.
	function askToAdd() {
		returnFocusTo = addButton;
		dialogTarget = { testCase: null };
	}

	function askToEdit(testCase: TestCaseSummary) {
		returnFocusTo = undefined;
		dialogTarget = { testCase };
	}

	function askToDelete(testCase: TestCaseSummary) {
		deleteError = null;
		returnFocusTo = undefined;
		deleting = testCase;
	}

	async function confirmDelete() {
		if (!deleting || isDeleteRunning) return;
		isDeleteRunning = true;
		const result = await removeTestCase(deleting);
		isDeleteRunning = false;
		if (!result.ok) {
			deleteError = formatErrorForUi(result.error);
			return;
		}
		returnFocusTo = mainElement;
		deleting = null;
		showToast('Test case deleted', 'success');
	}
</script>

{#snippet loadFailed(message: string, retry: () => void)}
	<div role="alert" class="flex items-center gap-3 px-3 pt-6 text-sm text-danger-fg">
		{message}
		<Button variant="secondary" size="sm" onclick={retry}>Try again</Button>
	</div>
{/snippet}

{#snippet loading(message: string)}
	<p role="status" class="px-3 pt-6 text-sm text-fg-muted">{message}</p>
{/snippet}

{#snippet table()}
	<table class="w-full table-fixed text-left text-sm">
		<thead class="text-[13px] text-fg-muted">
			<tr>
				<th class={HEADING}>Name</th>
				<th class="{HEADING} hidden w-[27%] md:table-cell">Variables</th>
				<th
					class="{HEADING} hidden w-[38%] md:table-cell {openTestCase
						? 'min-[68.75rem]:hidden'
						: ''}">Note</th
				>
				<th class="{HEADING} w-28 md:w-25"><span class="sr-only">Actions</span></th>
			</tr>
		</thead>
		<tbody>
			{#each testCases as testCase (testCase.id)}
				{@const isOpen = testCase.id === openId}
				<tr
					class="group relative border-b border-line-subtle {isOpen
						? 'bg-raised'
						: 'hover:bg-surface'}"
				>
					<td class="px-3 py-2">
						<button
							type="button"
							onclick={(event) => toggle(testCase.id, event.currentTarget)}
							aria-expanded={isOpen}
							title={testCase.name}
							class="block w-full cursor-pointer truncate text-left font-medium text-fg underline-offset-3 group-hover:underline after:absolute after:inset-0"
						>
							{testCase.name}
						</button>
					</td>
					<td
						class="hidden truncate px-3 py-2 md:table-cell"
						title={testCase.variableNames.join(', ')}
					>
						{#each testCase.variableNames as name (name)}
							<code
								class="mr-1.5 rounded px-1.5 font-mono text-xs text-fg {isOpen
									? 'bg-hover'
									: 'bg-raised'}">{name}</code
							>
						{/each}
					</td>
					<td
						class="hidden truncate px-3 py-2 text-fg-muted md:table-cell {openTestCase
							? 'min-[68.75rem]:hidden'
							: ''}"
					>
						{testCase.note}
					</td>
					<td class="px-3 py-2">
						<div class="flex justify-end gap-1">
							<IconButton
								size="sm"
								class={ROW_BUTTON}
								onclick={() => askToEdit(testCase)}
								title="Edit {testCase.name}"
								aria-label="Edit {testCase.name}"
							>
								<Pencil class="h-4 w-4" />
							</IconButton>
							<IconButton
								size="sm"
								class={ROW_BUTTON}
								onclick={() => askToDelete(testCase)}
								title="Delete {testCase.name}"
								aria-label="Delete {testCase.name}"
							>
								<Trash2 class="h-4 w-4" />
							</IconButton>
						</div>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
{/snippet}

<main
	bind:this={mainElement}
	tabindex="-1"
	class="flex h-full min-w-0 flex-1 flex-col bg-canvas focus:outline-none"
>
	{#if dataset}
		<PageHeader projectName={project.name} title={dataset.name} {parent}>
			{#if status === 'ready'}
				<Button
					variant="secondary"
					class="flex h-11 items-center gap-2 md:h-10"
					onclick={askToAdd}
					{@attach (button: HTMLElement) => {
						addButton = button;
					}}
				>
					<Plus class="h-4 w-4" aria-hidden="true" />
					Add Test Case
				</Button>
				{#if testCases.length > 0}
					<Button
						class="flex h-11 items-center gap-2 md:h-10"
						onclick={() => (isRunDialogOpen = true)}
					>
						<Play class="h-4 w-4" aria-hidden="true" />
						Run
					</Button>
				{/if}
			{/if}
		</PageHeader>
	{:else if datasetsStatus === 'ready'}
		<PageHeader projectName={project.name} title="Not found" {parent} />
	{:else}
		<PageHeader projectName={project.name} title="Datasets" />
	{/if}

	<!-- Escape closes the panel from the table and from the panel itself. -->
	<div class="relative flex min-h-0 flex-1" role="presentation" onkeydown={closeOnEscape}>
		<div class="min-w-0 flex-1 overflow-y-auto px-1 pb-4 md:px-4" inert={isCovering}>
			{#if !dataset && datasetsStatus === 'loading'}
				{@render loading('Loading datasets...')}
			{:else if !dataset && datasetsStatus === 'failed'}
				{@render loadFailed("Couldn't load datasets.", () => loadDatasets(project.id))}
			{:else if !dataset}
				<div class="flex flex-col items-center gap-1.5 pt-[20dvh] text-center text-sm">
					<p class="text-fg-muted">This dataset doesn't exist.</p>
					<a
						href={resolve('/projects/[projectId]/datasets', { projectId: project.id })}
						class="font-medium text-accent-fg hover:underline"
					>
						Back to Datasets
					</a>
				</div>
			{:else if status === 'loading'}
				{@render loading('Loading test cases...')}
			{:else if status === 'failed'}
				{@render loadFailed("Couldn't load test cases.", () => loadTestCases(datasetId))}
			{:else if testCases.length === 0}
				<div class="flex flex-col items-center gap-3 pt-[20dvh] text-center text-sm">
					<p class="text-fg-muted">No test cases in this dataset.</p>
					<Button variant="secondary" class="h-11 md:h-9" onclick={askToAdd}>Add Test Case</Button>
				</div>
			{:else}
				{@render table()}
			{/if}
		</div>
		{#if dataset && openTestCase}
			{#key openTestCase.id}
				<TestCasePanel
					testCase={openTestCase}
					{isCovering}
					onClose={closePanel}
					onOpenInPlayground={openInPlayground}
				/>
			{/key}
		{/if}
	</div>
</main>

{#if dataset}
	<RunDialog {project} {dataset} open={isRunDialogOpen} onClose={() => (isRunDialogOpen = false)} />
{/if}

<TestCaseDialog
	projectId={project.id}
	{datasetId}
	target={dialogTarget}
	{returnFocusTo}
	onClose={() => (dialogTarget = null)}
	onMissing={() => (returnFocusTo = mainElement)}
/>

<ConfirmDialog
	open={deleting !== null}
	title="Delete test case"
	message={deleting ? `"${deleting.name}" will be permanently deleted. ${RUNS_KEEP_COPIES}` : ''}
	error={deleteError}
	busy={isDeleteRunning}
	{returnFocusTo}
	onconfirm={confirmDelete}
	oncancel={() => (deleting = null)}
/>
