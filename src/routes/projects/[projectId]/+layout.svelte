<script lang="ts">
	import { untrack } from 'svelte';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import { openProject, setAvailableModels } from '$lib/state/chatStore.svelte';
	import { setEvalLimits } from '$lib/state/evaluation.svelte';
	import { lastProjectCookie } from '$lib/utils/project';

	let { data, children } = $props();

	let projectId = $derived(data.project.id);

	// Runs when another project opens, not when a refresh reloads this one: the store keeps the chat
	// list current, and a refresh or another tab must not change the last project.
	$effect(() => {
		const id = projectId;
		untrack(() => openProject(id, data.conversations));
		document.cookie = lastProjectCookie(id);
	});

	$effect(() => {
		const { evalLimits } = data;
		untrack(() => setEvalLimits(evalLimits));
	});

	$effect(() => {
		let superseded = false;
		data.models.then((result) => {
			if (!superseded) setAvailableModels(result.models);
		});
		return () => {
			superseded = true;
		};
	});
</script>

<svelte:head>
	<title>{data.project.name} - ChatSync</title>
</svelte:head>

<div class="flex h-screen bg-canvas">
	<Sidebar user={data.user} />
	<ChatWindow />
</div>
{@render children()}
