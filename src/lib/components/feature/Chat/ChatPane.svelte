<script lang="ts">
	import { getMessages, getIsLoading, models, type ModelId } from '$lib/state/chat.svelte';
	import MessageBubble from './MessageBubble.svelte';

	interface Props {
		modelId: ModelId;
	}

	let { modelId }: Props = $props();

	let messages = $derived(getMessages(modelId));
	let isLoading = $derived(getIsLoading(modelId));
	let model = $derived(models[modelId]);
	let showEmptyState = $derived(messages.length === 0 && !isLoading);
</script>

<div class="flex h-full flex-col bg-zinc-950">
	<header class="flex items-center gap-2 border-b border-zinc-800 px-4 py-3">
		<div class="h-2 w-2 rounded-full bg-emerald-500"></div>
		<h2 class="text-sm font-medium text-zinc-100">{model.name}</h2>
	</header>

	{#if showEmptyState}
		<div class="flex flex-1 flex-col items-center justify-center p-8">
			<div class="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800">
				<svg class="h-6 w-6 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
					<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
				</svg>
			</div>
			<p class="text-center text-sm text-zinc-400">
				Start typing to compare responses from {model.name}
			</p>
		</div>
	{:else}
		<div class="flex-1 overflow-y-auto p-4">
			<div class="space-y-4">
				{#each messages as message (message.id)}
					<MessageBubble {message} />
				{/each}
				{#if isLoading}
					<div class="flex gap-3">
						<div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-700">
							<svg class="h-5 w-5 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
								<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
							</svg>
						</div>
						<div class="flex items-center gap-1">
							<span class="h-2 w-2 animate-bounce rounded-full bg-zinc-500 [animation-delay:-0.3s]"></span>
							<span class="h-2 w-2 animate-bounce rounded-full bg-zinc-500 [animation-delay:-0.15s]"></span>
							<span class="h-2 w-2 animate-bounce rounded-full bg-zinc-500"></span>
						</div>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
