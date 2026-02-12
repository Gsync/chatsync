<script lang="ts">
	import Sidebar from '$lib/components/feature/Sidebar/Sidebar.svelte';
	import ChatWindow from '$lib/components/feature/Chat/ChatWindow.svelte';
	import { setAvailableModels, setConversations } from '$lib/state/chatStore.svelte';

	let { data } = $props();

	$effect(() => {
		setAvailableModels(data.models);
		setConversations(data.conversations);
	});
</script>

<div class="flex h-screen bg-zinc-950">
	<Sidebar user={data.user} />
	<ChatWindow />
</div>
