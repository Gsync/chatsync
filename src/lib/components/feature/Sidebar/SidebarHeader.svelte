<script lang="ts">
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { toggleSidebar } from '$lib/state/sidebar.svelte';
	import { startNewChat } from '$lib/state/chatStore.svelte';

	function handleNewChat() {
		startNewChat();
	}
</script>

<div class="flex items-center justify-between p-3">
	<IconButton onclick={toggleSidebar} aria-label="Toggle sidebar">
		<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M4 6h16M4 12h16M4 18h16"
			/>
		</svg>
	</IconButton>
	<IconButton onclick={handleNewChat} aria-label="New chat" title="New chat">
		<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M16 3a2.12 2.12 0 0 1 3 3l-9 9-4 1 1-4 9-9Z"
			/>
		</svg>
	</IconButton>
</div>
