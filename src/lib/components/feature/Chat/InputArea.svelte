<script lang="ts">
	import SendHorizontal from '@lucide/svelte/icons/send-horizontal';
	import Square from '@lucide/svelte/icons/square';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import {
		canClearSetup,
		clearSetupTexts,
		closePanel,
		getFillCount,
		getInputValue,
		getInvalidField,
		getVariableNames,
		markMissingValues,
		openPanel,
		setInputValue
	} from '$lib/state/chatSetup.svelte';
	import {
		hasChatStarted,
		sendMessage,
		getIsAnyLoading,
		getIsTurnInProgress,
		stopAllStreaming,
		hasAnyModelError
	} from '$lib/state/chatStore.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import { variableFieldId } from '$lib/utils/variables';
	import SourceLine from './SourceLine.svelte';
	import VariableFields from './VariableFields.svelte';

	const CLEAR_LABEL = 'Clear prompt, temperature, message and values';

	let inputValue = $derived(getInputValue());
	let isLoading = $derived(getIsAnyLoading());
	let modelError = $derived(hasAnyModelError());
	let isTurnInProgress = $derived(getIsTurnInProgress());
	let canSend = $derived(
		inputValue.trim().length > 0 && !isLoading && !isTurnInProgress && !modelError
	);

	let canClear = $derived(!hasChatStarted() && canClearSetup());
	let hasFields = $derived(getVariableNames().length > 0);
	let messageBox = $state<HTMLTextAreaElement>();

	$effect(() => {
		getFillCount();
		if (messageBox) messageBox.scrollTop = 0;
	});

	async function send() {
		const invalidField = getInvalidField();
		if (invalidField) {
			openPanel();
			await tick();
			document.getElementById(invalidField)?.focus();
			return;
		}
		const missingValue = markMissingValues();
		if (missingValue) {
			await tick();
			document.getElementById(variableFieldId(missingValue))?.focus();
			return;
		}
		closePanel();
		await sendMessage();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			if (canSend) send();
		}
	}
</script>

<div class="border-t border-line-subtle p-4">
	<div class="mx-auto max-w-3xl">
		<SourceLine />
		<div class="rounded-xl border border-line bg-raised">
			<VariableFields />
			<div class="flex items-start gap-3 px-4 py-3">
				<Textarea
					variant="plain"
					bind:value={getInputValue, setInputValue}
					onkeydown={handleKeydown}
					placeholder="Message ChatSync..."
					aria-label="Message"
					rows={2}
					class="field-sizing-content min-h-12 min-w-0 flex-1 {hasFields ? 'max-h-30' : 'max-h-54'}"
					{@attach (node) => {
						messageBox = node;
					}}
				/>
				{#if canClear}
					<IconButton
						onclick={() => clearSetupTexts(messageBox)}
						title={CLEAR_LABEL}
						aria-label={CLEAR_LABEL}
					>
						<X class="h-5 w-5" />
					</IconButton>
				{/if}
				{#if isLoading}
					<IconButton onclick={stopAllStreaming} tone="danger" aria-label="Stop response">
						<Square class="h-5 w-5 fill-current" />
					</IconButton>
				{:else if inputValue.trim().length > 0}
					<IconButton
						onclick={send}
						disabled={!canSend}
						tone={canSend ? 'accent' : 'default'}
						aria-label="Send message"
					>
						<SendHorizontal class="h-5 w-5" />
					</IconButton>
				{/if}
			</div>
		</div>
	</div>
</div>
