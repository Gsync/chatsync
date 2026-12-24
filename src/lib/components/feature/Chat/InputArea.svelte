<script lang="ts">
	import {
		getInputValue,
		setInputValue,
		sendMessage,
		getIsAnyLoading,
		getIsTurnInProgress,
		stopAllStreaming,
		hasAnyModelError
	} from '$lib/state/chatStore.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';

	let inputValue = $derived(getInputValue());
	let isLoading = $derived(getIsAnyLoading());
	let modelError = $derived(hasAnyModelError());
	let isTurnInProgress = $derived(getIsTurnInProgress());
	let canSend = $derived(
		inputValue.trim().length > 0 && !isLoading && !isTurnInProgress && !modelError
	);

	function handleInput(e: Event) {
		const target = e.target as HTMLTextAreaElement;
		setInputValue(target.value);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			if (canSend) sendMessage();
		}
	}
</script>

<div class="border-t border-zinc-800 p-4">
	<div class="mx-auto max-w-3xl">
		<div class="flex items-start gap-3 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3">
			<textarea
				value={inputValue}
				oninput={handleInput}
				onkeydown={handleKeydown}
				placeholder="Message ChatSync..."
				rows="2"
				class="max-h-32 min-h-[48px] flex-1 resize-none bg-transparent text-zinc-100 placeholder-zinc-500 focus:outline-none"
			></textarea>
			{#if isLoading}
				<IconButton
					onclick={stopAllStreaming}
					class="text-red-500 hover:text-red-400"
					aria-label="Stop response"
				>
					<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
						<rect x="4" y="4" width="16" height="16" rx="2" />
					</svg>
				</IconButton>
			{:else if inputValue.trim().length > 0}
				<IconButton
					onclick={sendMessage}
					disabled={!canSend}
					class={canSend ? 'text-emerald-500 hover:text-emerald-400' : ''}
					aria-label="Send message"
				>
					<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
						<path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
					</svg>
				</IconButton>
			{/if}
		</div>
		<p class="mt-2 text-center text-xs text-zinc-500">
			AI models can make mistakes. Check important info.
		</p>
	</div>
</div>
