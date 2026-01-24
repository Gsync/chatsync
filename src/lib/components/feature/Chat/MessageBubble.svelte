<script lang="ts">
	import Markdown from 'svelte-exmarkdown';
	import type { Message } from '$lib/state/chat.svelte';

	interface Props {
		message: Message;
	}

	let { message }: Props = $props();
	let isUser = $derived(message.role === 'user');
</script>

{#if isUser}
	<div class="flex justify-end">
		<div class="max-w-[85%]">
			<div class="inline-block rounded-2xl bg-emerald-600 px-4 py-2 text-white">
				{message.content}
			</div>
		</div>
	</div>
{:else}
	<div class="prose prose-sm prose-invert max-w-none">
		<Markdown md={message.content} />
		{#if message.isStreaming}<span class="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-current align-middle"></span>{/if}
	</div>
{/if}
