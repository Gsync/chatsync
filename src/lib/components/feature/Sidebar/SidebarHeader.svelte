<script lang="ts">
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { toggleSidebar } from '$lib/state/sidebar.svelte';
	import { startNewChat } from '$lib/state/chatStore.svelte';

	function handleNewChat() {
		startNewChat();
	}
</script>

<div class="flex items-center justify-between p-3" title="New Chat">
	<IconButton onclick={toggleSidebar} aria-label="Toggle sidebar" >
		<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M4 6h16M4 12h16M4 18h16"
			/>
		</svg>
	</IconButton>
	<IconButton onclick={handleNewChat} aria-label="New chat">
		<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
		</svg>
	</IconButton>
</div>
