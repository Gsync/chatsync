<script lang="ts">
	import { listValueNames, type TestCaseInputs } from '$lib/utils/testCaseInputs';
	import { findVariables, getValue, splitAtVariables } from '$lib/utils/variables';
	import TextBox from './TextBox.svelte';

	interface Props {
		// Tells screen readers which of two sets of inputs a text belongs to.
		prefix: string;
		inputs: TestCaseInputs;
		// Shown at a value that the message doesn't use.
		unusedNote?: string;
	}

	let { prefix, inputs, unusedNote }: Props = $props();

	const FIELD = 'flex flex-col gap-1.5';
	const LABEL = 'text-[13px] text-fg-muted';

	let usedNames = $derived(findVariables(inputs.template ?? ''));
</script>

{#if inputs.plainText !== null}
	<div class={FIELD}>
		<span class={LABEL}>Message</span>
		<TextBox label="{prefix}Message">{inputs.plainText}</TextBox>
	</div>
{:else if inputs.template !== null}
	<div class={FIELD}>
		<span class={LABEL}>Message template</span>
		<TextBox label="{prefix}Message template"
			>{#each splitAtVariables(inputs.template) as part, index (index)}{#if part.isVariable}<code
						class="rounded bg-raised box-decoration-clone px-1 py-px text-[0.93em]"
						>{part.text}</code
					>{:else}{part.text}{/if}{/each}</TextBox
		>
	</div>
{:else}
	<p class="text-fg-muted">No message</p>
{/if}
{#each listValueNames(inputs) as name (name)}
	<div class={FIELD}>
		<span class="font-mono text-xs wrap-anywhere text-fg-muted">{name}</span>
		{#if unusedNote && !usedNames.includes(name)}
			<span class="text-[13px] text-warning-fg">{unusedNote}</span>
		{/if}
		<TextBox label="{prefix}{name}">{getValue(inputs.variableValues, name)}</TextBox>
	</div>
{/each}
