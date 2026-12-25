<script lang="ts">
	import { untrack } from 'svelte';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import { setAvailableModels, setConversations } from '$lib/state/chatStore.svelte';
	import { setEvalLimits } from '$lib/state/evaluation.svelte';

	let { data, children } = $props();

	$effect(() => {
		const { conversations, evalLimits } = data;
		untrack(() => {
			setConversations(conversations);
			setEvalLimits(evalLimits);
		});
	});

	$effect(() => {
		const modelsPromise = data.models;
		untrack(() => {
			modelsPromise.then((result) => {
				setAvailableModels(result.models);
			});
		});
	});
</script>

<div class="flex h-screen bg-canvas">
	<Sidebar user={data.user} />
	<ChatWindow />
</div>
{@render children()}
