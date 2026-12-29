<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import ReplaceTextDialog from '$lib/components/feature/Chat/ReplaceTextDialog.svelte';
	import PromptsPage from '$lib/components/feature/Prompts/PromptsPage.svelte';
	import DatasetsPage from '$lib/components/feature/Datasets/DatasetsPage.svelte';
	import DatasetPage from '$lib/components/feature/Datasets/DatasetPage.svelte';
	import RunPage from '$lib/components/feature/Runs/RunPage.svelte';
	import RunsPage from '$lib/components/feature/Runs/RunsPage.svelte';
	import {
		leavePlayground,
		openProject,
		setAvailableModels,
		setModelsFailed
	} from '$lib/state/chatStore.svelte';
	import { loadDatasets } from '$lib/state/datasets.svelte';
	import { setEvalLimits } from '$lib/state/evaluation.svelte';
	import { loadPrompts } from '$lib/state/prompts.svelte';
	import { loadRuns } from '$lib/state/runs.svelte';
	import { closeSidebarOnPhone } from '$lib/state/sidebar.svelte';
	import { lastProjectCookie, type ProjectSection } from '$lib/utils/project';

	const PROMPTS_ROUTE = '/projects/[projectId]/prompts';
	const DATASETS_ROUTE = '/projects/[projectId]/datasets';
	const DATASET_ROUTE = '/projects/[projectId]/datasets/[datasetId]';
	const RUNS_ROUTE = '/projects/[projectId]/runs';
	const RUN_ROUTE = '/projects/[projectId]/runs/[runId]';
	const SETTINGS_ROUTE = '/projects/[projectId]/settings';

	let { data, children } = $props();

	let projectId = $derived(data.project.id);
	let section = $state<ProjectSection>(sectionOf(page.route.id));
	// Kept beside the section, because Settings has no dataset or run in its address.
	let datasetId = $state<string | null>(page.params.datasetId ?? null);
	let runId = $state<string | null>(page.params.runId ?? null);

	function sectionOf(routeId: string | null): ProjectSection {
		if (routeId === PROMPTS_ROUTE) return 'prompts';
		if (routeId === RUNS_ROUTE || routeId === RUN_ROUTE) return 'runs';
		return routeId === DATASETS_ROUTE || routeId === DATASET_ROUTE ? 'datasets' : 'playground';
	}

	afterNavigate(({ to }) => {
		const routeId = to?.route.id ?? null;
		// Settings opens over the page it was opened from, and replies continue behind it.
		if (routeId === SETTINGS_ROUTE) return;
		section = sectionOf(routeId);
		datasetId = to?.params?.datasetId ?? null;
		runId = to?.params?.runId ?? null;
		if (section !== 'playground') leavePlayground();
	});

	// Runs when another project opens, not when a refresh reloads this one: the store keeps the chat
	// list current, and a refresh or another tab must not change the last project.
	$effect(() => {
		const id = projectId;
		untrack(() => {
			openProject(id, data.conversations);
			loadPrompts(id);
			loadDatasets(id);
			loadRuns(id);
		});
		document.cookie = lastProjectCookie(id);
		closeSidebarOnPhone();
	});

	$effect(() => {
		const { evalLimits } = data;
		untrack(() => setEvalLimits(evalLimits));
	});

	$effect(() => {
		let superseded = false;
		data.models.then(
			(result) => {
				if (!superseded) setAvailableModels(result.models);
			},
			() => {
				if (!superseded) setModelsFailed();
			}
		);
		return () => {
			superseded = true;
		};
	});
</script>

<svelte:head>
	<title>{data.project.name} - ChatSync</title>
</svelte:head>

<div class="flex h-screen bg-canvas">
	<Sidebar user={data.user} project={data.project} projects={data.projects} {section} />
	<ChatWindow project={data.project} isVisible={section === 'playground'} />
	{#if section === 'prompts'}
		<PromptsPage project={data.project} />
	{:else if section === 'datasets' && datasetId}
		{#key datasetId}<DatasetPage project={data.project} {datasetId} />{/key}
	{:else if section === 'datasets'}
		<DatasetsPage project={data.project} />
	{:else if section === 'runs' && runId}
		{#key runId}<RunPage project={data.project} {runId} />{/key}
	{:else if section === 'runs'}
		<RunsPage project={data.project} />
	{/if}
</div>
<!-- The Playground, the Prompts page and a dataset page can ask before replacing the Playground's text. -->
<ReplaceTextDialog />
{@render children()}
