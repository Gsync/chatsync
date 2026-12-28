<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import ReplaceTextDialog from '$lib/components/feature/Chat/ReplaceTextDialog.svelte';
	import PromptsPage from '$lib/components/feature/Prompts/PromptsPage.svelte';
	import {
		leavePlayground,
		openProject,
		setAvailableModels,
		setModelsFailed
	} from '$lib/state/chatStore.svelte';
	import { loadDatasets } from '$lib/state/datasets.svelte';
	import { setEvalLimits } from '$lib/state/evaluation.svelte';
	import { loadPrompts } from '$lib/state/prompts.svelte';
	import { closeSidebarOnPhone } from '$lib/state/sidebar.svelte';
	import { lastProjectCookie, type ProjectSection } from '$lib/utils/project';

	const PROMPTS_ROUTE = '/projects/[projectId]/prompts';
	const SETTINGS_ROUTE = '/projects/[projectId]/settings';

	let { data, children } = $props();

	let projectId = $derived(data.project.id);
	let section = $state<ProjectSection>(sectionOf(page.route.id));

	function sectionOf(routeId: string | null): ProjectSection {
		return routeId === PROMPTS_ROUTE ? 'prompts' : 'playground';
	}

	afterNavigate(({ to }) => {
		const routeId = to?.route.id ?? null;
		// Settings opens over the page it was opened from, and replies continue behind it.
		if (routeId === SETTINGS_ROUTE) return;
		section = sectionOf(routeId);
		if (section === 'prompts') leavePlayground();
	});

	// Runs when another project opens, not when a refresh reloads this one: the store keeps the chat
	// list current, and a refresh or another tab must not change the last project.
	$effect(() => {
		const id = projectId;
		untrack(() => {
			openProject(id, data.conversations);
			loadPrompts(id);
			loadDatasets(id);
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
	{/if}
</div>
<!-- Both pages can ask before replacing the Playground's text. -->
<ReplaceTextDialog />
{@render children()}
