<script lang="ts">
	import { getSource } from '$lib/state/chatSetup.svelte';
	import { getNotes, getRecipients } from '$lib/state/chatStore.svelte';
	import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';

	const NAME = 'font-medium text-fg';

	let source = $derived(getSource());
	let recipients = $derived(getRecipients());
	let notes = $derived(getNotes());
</script>

{#if source}
	<section
		aria-label="Test case"
		class="mb-2.5 px-1 text-[13px] leading-4.5 wrap-anywhere text-fg-muted"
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
	</section>
{/if}
