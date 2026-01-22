<script lang="ts">
	import { mockChats } from '$lib/services/mockChats';
	import ChatListItem from './ChatListItem.svelte';
</script>

<div class="flex-1 overflow-y-auto px-3 py-2">
	<div class="mb-2 text-xs font-medium text-zinc-500">Recent</div>
	<div class="space-y-1">
		{#each mockChats as chat}
			<ChatListItem {chat} />
		{/each}
	</div>
</div>
