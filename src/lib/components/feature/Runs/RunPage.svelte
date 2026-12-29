<script lang="ts">
	import Square from '@lucide/svelte/icons/square';
	import { onMount, tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { focusPlayground } from '$lib/components/feature/Chat/focusPlayground';
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import Banner from '$lib/components/ui/Banner.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import { requestScenario } from '$lib/state/chatStore.svelte';
	import { getPrompts, getPromptsStatus, loadPrompts } from '$lib/state/prompts.svelte';
	import {
		getOpenRun,
		getOpenRunStatus,
		hasUpdateFailed,
		retryOpenRun,
		stopOpenRun,
		watchRun
	} from '$lib/state/runs.svelte';
	import type { Project, ResultDetails } from '$lib/types/database';
	import { formatErrorForUi } from '$lib/utils/apiClient';
	import {
		describeRunAnnouncement,
		describeRunEnd,
		RUN_MISSING,
		type RunStatus
	} from '$lib/utils/run';
	import type { ReferenceReply } from '$lib/utils/scenario';
	import ResultPanel from './ResultPanel.svelte';
	import ResultsTable from './ResultsTable.svelte';
	import RunFacts from './RunFacts.svelte';

	const STOP_ID = 'stop-run';

	let { project, runId }: { project: Project; runId: string } = $props();

	// 80rem is 1280px, Tailwind's xl. Below it an open result covers the rest.
	const isWide = new MediaQuery('min-width: 80rem');

	let loaded = $derived(getOpenRun());
	// A run of another project doesn't exist under this address.
	let run = $derived(loaded?.projectId === project.id ? loaded : null);
	let status = $derived(getOpenRunStatus());
	let isMissing = $derived(status === 'missing' || (loaded !== null && !run));
	let openId = $state<string | null>(null);
	let openIndex = $derived(run?.results.findIndex(({ id }) => id === openId) ?? -1);
	let openResult = $derived(run?.results[openIndex]);
	let isCovering = $derived(openResult !== undefined && !isWide.current);
	let endNote = $derived(run && describeRunEnd({ ...run, notRun: run.total - run.finished }));
	let runStatus = $derived(run?.status);
	let wasRunning = false;
	let announcement = $state('');
	let isStopping = false;
	let isOpening = false;
	let mainElement = $state<HTMLElement>();

	let parent = $derived({
		label: 'Runs',
		href: resolve('/projects/[projectId]/runs', { projectId: project.id })
	});

	onMount(() => watchRun(runId));

	// Only a run that was seen running announces its end.
	async function followRun(next: RunStatus | undefined) {
		if (next === 'running') {
			wasRunning = true;
			return;
		}
		if (!run || !wasRunning) return;
		wasRunning = false;
		announcement = describeRunAnnouncement(run);
		// Read before the update removes the button, which would drop the focus.
		if (document.activeElement?.id !== STOP_ID) return;
		await tick();
		mainElement?.focus();
	}

	$effect.pre(() => {
		const next = runStatus;
		untrack(() => followRun(next));
	});

	async function stop() {
		if (isStopping) return;
		isStopping = true;
		const error = await stopOpenRun();
		isStopping = false;
		if (error) showToast(formatErrorForUi(error), 'error');
	}

	function focusRow(id: string | null) {
		document.getElementById(`result-${id}`)?.focus();
	}

	async function closeResult() {
		const id = openId;
		openId = null;
		// An inert button can't take focus, so wait until the table is uncovered.
		await tick();
		focusRow(id);
	}

	function toggle(id: string) {
		openId = openId === id ? null : id;
	}

	async function stepTo(id: string) {
		openId = id;
		await tick();
		document.getElementById(`result-${id}`)?.scrollIntoView({ block: 'nearest' });
	}

	async function showPlayground() {
		await goto(resolve('/projects/[projectId]', { projectId: project.id }));
		focusPlayground();
	}

	// The list can be older than an edit in another tab. False if the user has moved on meanwhile.
	async function refreshPrompts(resultId: string): Promise<boolean> {
		const { pathname } = page.url;
		await loadPrompts(project.id);
		return page.url.pathname === pathname && openId === resultId;
	}

	function toReference(result: ResultDetails, modelName: string): ReferenceReply | undefined {
		if (result.status !== 'done') return undefined;
		const { template, userMessage, variableValues, reply, finishReason } = result;
		return {
			title: 'Reply in this run',
			modelName,
			reply: reply ?? '',
			isCut: finishReason === 'length',
			inputs: { plainText: template === null ? userMessage : null, template, variableValues }
		};
	}

	// What this run sent, not the test case's original prompt and model.
	async function openInPlayground(result: ResultDetails, button: HTMLElement) {
		if (isOpening) return;
		isOpening = true;
		const isStillOpen = await refreshPrompts(result.id);
		isOpening = false;
		if (!run || !isStillOpen) return;
		const { systemPrompt, template, userMessage, variableValues, name, prompt } = result;
		const { temperature, modelId, modelName, datasetName } = run;
		requestScenario(
			{
				scenario: {
					systemPrompt,
					template: template ?? userMessage,
					isPlainText: template === null,
					values: variableValues,
					temperature,
					modelId,
					modelName
				},
				label: { name, datasetName },
				prompts: getPromptsStatus() === 'ready' ? getPrompts() : null,
				usedPrompt: prompt,
				reference: toReference(result, modelName)
			},
			{ onStart: showPlayground, focusOnCancel: button }
		);
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape' && openResult) closeResult();
	}
</script>

<main
	bind:this={mainElement}
	tabindex="-1"
	class="flex h-full min-w-0 flex-1 flex-col bg-canvas focus:outline-none"
>
	{#if run}
		<PageHeader projectName={project.name} title={run.promptName} {parent}>
			{#if run.status === 'running'}
				<Button
					id={STOP_ID}
					variant="secondary"
					class="flex h-11 items-center gap-2 md:h-10"
					onclick={stop}
				>
					<Square class="h-4 w-4 text-danger-fg" aria-hidden="true" />
					Stop
				</Button>
			{/if}
		</PageHeader>
	{:else}
		<PageHeader projectName={project.name} title={isMissing ? 'Not found' : 'Run'} {parent} />
	{/if}

	{#if run?.status === 'running' && hasUpdateFailed()}
		<Banner tone="warning">
			Couldn't update this page. Trying again... The run continues on the server.
		</Banner>
	{:else if run && endNote}
		<Banner tone={endNote.tone}>
			<span class="min-w-0 wrap-anywhere">{endNote.text}</span>
			{#if run.errorCause === 'key'}
				<a
					href={resolve('/projects/[projectId]/settings', { projectId: project.id })}
					class="font-medium underline"
				>
					Open Settings
				</a>
			{/if}
		</Banner>
	{/if}

	{#if run}
		<!-- Escape closes the result from the table and from the result itself. -->
		<div
			class="relative flex min-h-0 flex-1 flex-col"
			role="presentation"
			onkeydown={closeOnEscape}
		>
			<div inert={isCovering}>
				<RunFacts {run} />
			</div>
			<div class="flex min-h-0 flex-1">
				<div
					class="min-w-0 flex-1 overflow-y-auto px-1 pb-4 {openResult
						? 'md:px-4 xl:w-80 xl:flex-none xl:border-r xl:border-line xl:px-2'
						: 'md:px-4'}"
					inert={isCovering}
				>
					<ResultsTable results={run.results} {openId} onToggle={toggle} />
				</div>
				{#if openResult}
					<ResultPanel
						{runId}
						{run}
						result={openResult}
						previous={run.results[openIndex - 1]}
						next={run.results[openIndex + 1]}
						{isCovering}
						onOpenInPlayground={openInPlayground}
						onStep={stepTo}
						onClose={closeResult}
					/>
				{/if}
			</div>
		</div>
	{:else if isMissing}
		<div class="flex flex-col items-center gap-1.5 pt-[20dvh] text-center text-sm">
			<p class="text-fg-muted">{RUN_MISSING}</p>
			<a
				href={resolve('/projects/[projectId]/runs', { projectId: project.id })}
				class="font-medium text-accent-fg hover:underline"
			>
				Back to Runs
			</a>
		</div>
	{:else if status === 'failed'}
		<div role="alert" class="flex items-center gap-3 px-4 pt-6 text-sm text-danger-fg">
			Couldn't load this run.
			<Button variant="secondary" size="sm" onclick={retryOpenRun}>Try again</Button>
		</div>
	{:else}
		<p role="status" class="px-4 pt-6 text-sm text-fg-muted">Loading run...</p>
	{/if}

	<div role="status" class="sr-only">{announcement}</div>
</main>
