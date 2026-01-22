<script lang="ts">
	import type { ChatHistoryItem } from '$lib/services/mockChats';

	interface Props {
		chat: ChatHistoryItem;
		active?: boolean;
	}

	let { chat, active = false }: Props = $props();
</script>

<button
	class="group flex w-full flex-col gap-1 rounded-lg px-3 py-2 text-left transition-colors {active
		? 'bg-zinc-800'
		: 'hover:bg-zinc-800'}"
>
	<span class="truncate text-sm text-zinc-100">{chat.title}</span>
	<span class="truncate text-xs text-zinc-500">{chat.preview}</span>
</button>
