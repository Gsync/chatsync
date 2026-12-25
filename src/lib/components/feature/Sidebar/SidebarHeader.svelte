<script lang="ts">
	import Menu from '@lucide/svelte/icons/menu';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { toggleSidebar } from '$lib/state/sidebar.svelte';
	import { startNewChat } from '$lib/state/chatStore.svelte';

	function handleNewChat() {
		startNewChat();
	}
</script>

<div class="flex items-center justify-between p-3">
	<IconButton onclick={toggleSidebar} aria-label="Toggle sidebar">
		<Menu class="h-5 w-5" />
	</IconButton>
	<IconButton onclick={handleNewChat} aria-label="New chat" title="New chat">
		<SquarePen class="h-5 w-5" />
	</IconButton>
</div>
