<script lang="ts">
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import type { ConversationSummary } from '$lib/types/database';
	import {
		loadConversation,
		deleteConversation,
		getCurrentConversationId
	} from '$lib/state/chatStore.svelte';
	import { closeSidebarOnPhone } from '$lib/state/sidebar.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';

	interface Props {
		conversation: ConversationSummary;
	}

	let { conversation }: Props = $props();

	let currentId = $derived(getCurrentConversationId());
	let active = $derived(currentId === conversation.id);
	let showDeleteConfirm = $state(false);

	async function handleClick() {
		closeSidebarOnPhone();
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
		? 'bg-raised'
		: 'hover:bg-raised'}"
>
	<button onclick={handleClick} class="min-w-0 flex-1 cursor-pointer text-left">
		<span class="block truncate text-sm text-fg">{conversation.title || 'New chat'}</span>
		<span class="block truncate text-xs text-fg-subtle">{formatDate(conversation.updatedAt)}</span>
	</button>
	<button
		onclick={handleDelete}
		class="shrink-0 cursor-pointer rounded p-1 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 hover:bg-hover hover:text-fg"
		aria-label="Delete conversation"
	>
		<Trash2 class="h-4 w-4" />
	</button>
</div>

<ConfirmDialog
	bind:open={showDeleteConfirm}
	title="Delete conversation"
	message="This conversation will be permanently deleted. This action cannot be undone."
	onconfirm={confirmDelete}
	oncancel={cancelDelete}
/>
