<script lang="ts">
	import { tick } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import {
		getVariableNames,
		getVariableValue,
		isPlainText,
		isValueMissing,
		setPlainText,
		setVariableValue
	} from '$lib/state/chatSetup.svelte';
	import { variableFieldId } from '$lib/utils/variables';

	let names = $derived(getVariableNames());
	let switchButton: HTMLElement | undefined;

	// Each button replaces the other, so the keyboard would lose its place.
	async function switchTo(isPlain: boolean) {
		setPlainText(isPlain);
		await tick();
		switchButton?.focus();
	}
</script>

{#snippet switcher(label: string, isPlain: boolean)}
	<Button
		variant="ghost"
		size="sm"
		onclick={() => switchTo(isPlain)}
		class="h-8 shrink-0 hover:bg-hover md:h-6"
		{@attach (node: HTMLElement) => {
			switchButton = node;
		}}
	>
		{label}
	</Button>
{/snippet}

{#if isPlainText()}
	<div class="flex items-center gap-3 border-b border-line py-2 pr-2 pl-4">
		<p role="status" class="flex-1 text-sm text-fg-muted">Variables are off for this message.</p>
		{@render switcher('Use variables', false)}
	</div>
{:else if names.length > 0}
	<div role="group" aria-labelledby="variables-title" class="border-b border-line">
		<div class="flex items-center gap-3 py-2 pr-2 pl-4">
			<span id="variables-title" class="flex-1 text-[13px] text-fg-muted">Variables</span>
			{@render switcher('Send as plain text', true)}
		</div>
		<!-- About three fields fit. Then this list scrolls, so the replies and Send stay visible. -->
		<div class="grid max-h-[min(200px,28dvh)] gap-2.5 overflow-y-auto px-4 pb-3">
			{#each names as name (name)}
				{@const id = variableFieldId(name)}
				{@const isMissing = isValueMissing(name)}
				<div class="grid gap-1">
					<label for={id} class="font-mono text-[13px] wrap-anywhere text-fg">{name}</label>
					<Textarea
						{id}
						bind:value={() => getVariableValue(name), (value) => setVariableValue(name, value)}
						rows={1}
						aria-required="true"
						aria-invalid={isMissing}
						aria-describedby={isMissing ? `${id}-error` : undefined}
						class="field-sizing-content max-h-24.5 min-h-9.5 w-full scroll-my-7 bg-surface! aria-invalid:border-danger-fg!"
					/>
					{#if isMissing}
						<p id="{id}-error" class="text-[13px] text-danger-fg">Enter a value for {name}.</p>
					{/if}
				</div>
			{/each}
		</div>
	</div>
{/if}
