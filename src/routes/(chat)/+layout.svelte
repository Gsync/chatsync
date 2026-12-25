<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import { setAvailableModels, setConversations } from '$lib/state/chatStore.svelte';
	import { setEvalLimits } from '$lib/state/evaluation.svelte';

	let { data, children } = $props();

	// Only once: the store keeps the list current, and a settings refresh could bring back an older one.
	onMount(() => setConversations(data.conversations));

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

<div class="flex h-screen bg-canvas">
	<Sidebar user={data.user} />
	<ChatWindow />
</div>
{@render children()}
