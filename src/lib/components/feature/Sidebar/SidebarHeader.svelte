<script lang="ts">
	import Globe from '@lucide/svelte/icons/globe';
	import Menu from '@lucide/svelte/icons/menu';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { closeSidebarOnPhone, toggleSidebar } from '$lib/state/sidebar.svelte';
	import { requestNewChat } from '$lib/state/chatStore.svelte';

	let { showNewChat }: { showNewChat: boolean } = $props();

	function handleNewChat() {
		requestNewChat();
		closeSidebarOnPhone();
	}
</script>

<div class="flex items-center gap-2 p-3">
	<IconButton onclick={toggleSidebar} aria-label="Toggle sidebar">
		<Menu class="h-5 w-5" />
	</IconButton>
	<Globe class="h-4 w-4 shrink-0 text-accent-fg" />
	<span class="flex-1 text-sm font-semibold text-fg">ChatSync</span>
	{#if showNewChat}
		<IconButton onclick={handleNewChat} aria-label="New chat" title="New chat">
			<SquarePen class="h-5 w-5" />
		</IconButton>
	{/if}
</div>
