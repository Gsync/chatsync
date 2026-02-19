<script lang="ts">
	import { untrack } from 'svelte';
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import { setAvailableModels, setConversations } from '$lib/state/chatStore.svelte';

	let { data } = $props();

	$effect(() => {
		const models = data.models;
		const conversations = data.conversations;
		untrack(() => {
			setAvailableModels(models);
			setConversations(conversations);
		});
	});
</script>

<div class="flex h-screen bg-zinc-950">
	<Sidebar user={data.user} />
	<ChatWindow />
</div>
