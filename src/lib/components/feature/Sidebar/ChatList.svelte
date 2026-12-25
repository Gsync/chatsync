<script lang="ts">
	import { getConversations } from '$lib/state/chatStore.svelte';
	import ChatListItem from './ChatListItem.svelte';

	let conversations = $derived(getConversations());
</script>

<div class="flex-1 overflow-y-auto px-3 py-2">
	{#if conversations.length > 0}
		<div class="mb-2 text-xs font-medium text-fg-subtle">Recent</div>
		<div class="space-y-1">
			{#each conversations as conversation (conversation.id)}
				<ChatListItem {conversation} />
			{/each}
		</div>
	{:else}
		<div class="py-4 text-center text-sm text-fg-subtle">No conversations yet</div>
	{/if}
</div>
