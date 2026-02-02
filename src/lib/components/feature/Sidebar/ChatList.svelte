<script lang="ts">
	import { getConversations, fetchConversations } from '$lib/state/chatStore.svelte';
	import ChatListItem from './ChatListItem.svelte';

	let conversations = $derived(getConversations());

	$effect(() => {
		fetchConversations();
	});
</script>

<div class="flex-1 overflow-y-auto px-3 py-2">
	{#if conversations.length > 0}
		<div class="mb-2 text-xs font-medium text-zinc-500">Recent</div>
		<div class="space-y-1">
			{#each conversations as conversation (conversation.id)}
				<ChatListItem {conversation} />
			{/each}
		</div>
	{:else}
		<div class="py-4 text-center text-sm text-zinc-500">No conversations yet</div>
	{/if}
</div>
