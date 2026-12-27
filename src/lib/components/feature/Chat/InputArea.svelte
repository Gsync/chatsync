<script lang="ts">
	import SendHorizontal from '@lucide/svelte/icons/send-horizontal';
	import Square from '@lucide/svelte/icons/square';
	import { getInputValue, setInputValue } from '$lib/state/chatSetup.svelte';
	import {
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

<div class="border-t border-line-subtle p-4">
	<div class="mx-auto max-w-3xl">
		<div class="flex items-start gap-3 rounded-xl border border-line bg-raised px-4 py-3">
			<textarea
				value={inputValue}
				oninput={handleInput}
				onkeydown={handleKeydown}
				placeholder="Message ChatSync..."
				rows="2"
				class="max-h-32 min-h-[48px] flex-1 resize-none bg-transparent text-fg placeholder-fg-subtle focus:outline-none"
			></textarea>
			{#if isLoading}
				<IconButton onclick={stopAllStreaming} tone="danger" aria-label="Stop response">
					<Square class="h-5 w-5 fill-current" />
				</IconButton>
			{:else if inputValue.trim().length > 0}
				<IconButton
					onclick={sendMessage}
					disabled={!canSend}
					tone={canSend ? 'accent' : 'default'}
					aria-label="Send message"
				>
					<SendHorizontal class="h-5 w-5" />
				</IconButton>
			{/if}
		</div>
		<p class="mt-2 text-center text-xs text-fg-subtle">
			AI models can make mistakes. Check important info.
		</p>
	</div>
</div>
