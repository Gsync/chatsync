<script lang="ts">
	import type { Conversation } from '$lib/types/database';
	import {
		loadConversation,
		deleteConversation,
		getCurrentConversationId
	} from '$lib/state/chatStore.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';

	interface Props {
		conversation: Conversation;
	}

	let { conversation }: Props = $props();

	let currentId = $derived(getCurrentConversationId());
	let active = $derived(currentId === conversation.id);
	let showDeleteConfirm = $state(false);

	async function handleClick() {
		await loadConversation(conversation.id);
	}

	function handleDelete(e: MouseEvent) {
		e.stopPropagation();
		showDeleteConfirm = true;
	}

	async function confirmDelete() {
		showDeleteConfirm = false;
		await deleteConversation(conversation.id);
	}

	function cancelDelete() {
		showDeleteConfirm = false;
	}

	function formatDate(date: Date | string): string {
		const d = new Date(date);
		const now = new Date();
		const diff = now.getTime() - d.getTime();
		const days = Math.floor(diff / (1000 * 60 * 60 * 24));
		if (days === 0) return 'Today';
		if (days === 1) return 'Yesterday';
		if (days < 7) return `${days} days ago`;
		return d.toLocaleDateString();
	}
</script>

<div
	class="group flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors {active
		? 'bg-zinc-800'
		: 'hover:bg-zinc-800'}"
>
	<button onclick={handleClick} class="min-w-0 flex-1 cursor-pointer text-left">
		<span class="block truncate text-sm text-zinc-100">{conversation.title || 'New chat'}</span>
		<span class="block truncate text-xs text-zinc-500">{formatDate(conversation.updatedAt)}</span>
	</button>
	<button
		onclick={handleDelete}
		class="shrink-0 cursor-pointer rounded p-1 text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-zinc-700 hover:text-zinc-300"
		aria-label="Delete conversation"
	>
		<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
			/>
		</svg>
	</button>
</div>

<ConfirmDialog
	bind:open={showDeleteConfirm}
	title="Delete conversation"
	message="This conversation will be permanently deleted. This action cannot be undone."
	onconfirm={confirmDelete}
	oncancel={cancelDelete}
/>
