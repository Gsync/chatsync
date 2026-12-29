<script lang="ts">
	import { tick } from 'svelte';
	import InputTexts from '$lib/components/feature/Datasets/InputTexts.svelte';
	import TextBox from '$lib/components/feature/Datasets/TextBox.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import {
		getChangedValueNames,
		getSource,
		getUnusedValueNames,
		saveChangedValues
	} from '$lib/state/chatSetup.svelte';
	import { getNotes, getRecipients } from '$lib/state/chatStore.svelte';
	import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';
	import { formatErrorForUi, type ApiClientError } from '$lib/utils/apiClient';
	import { isOutOfDate } from '$lib/utils/dataset';
	import { MARK_LABELS } from '$lib/utils/run';
	import type { ReferenceReply } from '$lib/utils/scenario';

	const NAME = 'font-medium text-fg';

	let source = $derived(getSource());
	let recipients = $derived(getRecipients());
	let notes = $derived(getNotes());
	let unusedNames = $derived(getUnusedValueNames());
	let changedNames = $derived(getChangedValueNames());
	let reference = $derived(source?.reference);
	// The reply itself, so another test case starts with its reply closed.
	let openReference = $state.raw<ReferenceReply | null>(null);
	let isReplyOpen = $derived(reference !== undefined && reference === openReference);
	let section = $state<HTMLElement>();
	let isSaving = false;

	function describeFailure(error: ApiClientError): string {
		if (isOutOfDate(error.details)) {
			return 'This test case was changed since you opened it. Open it again to save changes.';
		}
		const isRefusal = error.status === 400 || error.status === 404;
		return isRefusal ? error.message : formatErrorForUi(error);
	}

	async function save() {
		if (isSaving) return;
		isSaving = true;
		const error = await saveChangedValues();
		isSaving = false;
		if (error) {
			showToast(describeFailure(error), 'error');
			return;
		}
		showToast('Test case updated', 'success');
		await tick();
		// The button is gone once everything is saved, which drops the focus.
		if (document.activeElement === document.body) section?.focus();
	}
</script>

{#if source}
	<section
		bind:this={section}
		tabindex="-1"
		aria-label="Test case"
		class="mb-2.5 px-1 text-[13px] leading-4.5 wrap-anywhere text-fg-muted focus:outline-none"
	>
		<div class="flex flex-wrap gap-x-4 gap-y-0.5">
			<p>
				From test case: <span class={NAME}>{source.label.name}</span> ({source.label.datasetName})
			</p>
			{#if recipients.length > 0}
				<p>
					Sends to:
					{#each recipients as { id, name, provider }, index (id)}
						{index > 0 ? ', ' : ''}<span class={NAME}>{name}</span>
						({PROVIDER_DISPLAY_NAMES[provider]}){/each}
				</p>
			{/if}
		</div>
		{#each notes as { text, isWarning } (text)}
			<p class="mt-0.5 text-pretty {isWarning ? 'text-warning-fg' : ''}">{text}</p>
		{/each}
		{#if unusedNames.length > 0}
			<p class="mt-0.5">Not in the message: {unusedNames.join(', ')}</p>
		{/if}
		{#if changedNames.length > 0}
			<div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
				<p>Changed: {changedNames.join(', ')}</p>
				<Button variant="secondary" size="sm" onclick={save} class="h-8 md:h-6">
					Save changes to test case
				</Button>
			</div>
		{/if}
		{#if reference}
			{@const { title, modelName, reply, isCut, inputs } = reference}
			<Button
				variant="secondary"
				size="sm"
				onclick={() => (openReference = isReplyOpen ? null : reference)}
				aria-expanded={isReplyOpen}
				class="mt-1 h-8 md:h-6"
			>
				{isReplyOpen ? 'Hide' : 'Show'}
				{title.toLowerCase()}
			</Button>
			{#if isReplyOpen}
				<div
					role="group"
					aria-label={title}
					class="mt-2 grid max-h-60 grid-cols-1 gap-3 overflow-y-auto rounded-lg border border-line p-3 text-sm"
				>
					<p class="flex flex-wrap items-baseline gap-x-2 font-semibold text-fg">
						{title}
						<span class="font-normal">{modelName}</span>
					</p>
					{#if isCut}
						<p class="text-[13px] text-warning-fg">{MARK_LABELS.cut}</p>
					{/if}
					{#if reply.trim()}
						<TextBox label={title} isTall>{reply}</TextBox>
					{:else}
						<p>{MARK_LABELS.empty}</p>
					{/if}
					<InputTexts prefix="{title}: " {inputs} unusedNote="Not used, so not sent" />
				</div>
			{/if}
		{/if}
	</section>
{/if}
