<script lang="ts">
	import type { Message } from '$lib/state/chat.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';

	interface Props {
		message: Message;
	}

	let { message }: Props = $props();
	let isUser = $derived(message.role === 'user');
</script>

<div class="flex gap-4 {isUser ? 'flex-row-reverse' : ''}">
	<div class="shrink-0">
		{#if isUser}
			<Avatar initials="JD" size="sm" />
		{:else}
			<div class="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-700">
				<svg class="h-5 w-5 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
					<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
				</svg>
			</div>
		{/if}
	</div>
	<div class="max-w-[80%] {isUser ? 'text-right' : ''}">
		<div
			class="inline-block rounded-2xl px-4 py-2 {isUser
				? 'bg-emerald-600 text-white'
				: 'bg-zinc-800 text-zinc-100'}"
		>
			{message.content}{#if message.isStreaming}<span class="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-current"></span>{/if}
		</div>
	</div>
</div>
