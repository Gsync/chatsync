<script lang="ts">
	import { untrack } from 'svelte';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import { setAvailableModels, setConversations } from '$lib/state/chatStore.svelte';

	let { data } = $props();

	$effect(() => {
		const conversations = data.conversations;
		untrack(() => {
			setConversations(conversations);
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

<div class="flex h-screen bg-zinc-950">
	<Sidebar user={data.user} />
	<ChatWindow />
</div>
