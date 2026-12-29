<script lang="ts">
	import type { Snippet } from 'svelte';
	import TextBox from '$lib/components/feature/Datasets/TextBox.svelte';

	interface Props {
		// Tells screen readers which of the two prompts a text belongs to.
		prefix?: string;
		systemPrompt: string;
		template: string | null;
		temperature: number | null;
		// Shown between the template and the temperature.
		children?: Snippet;
	}

	let { prefix = '', systemPrompt, template, temperature, children }: Props = $props();

	const LABEL = 'text-[13px] text-fg-muted';
</script>

<div class="flex flex-col gap-1.5">
	<span class={LABEL}>System prompt</span>
	{#if systemPrompt}
		<TextBox label="{prefix}System prompt">{systemPrompt}</TextBox>
	{:else}
		<p class="text-fg-muted">No system prompt</p>
	{/if}
</div>
{#if template !== null}
	<div class="flex flex-col gap-1.5">
		<span class={LABEL}>Message template</span>
		<TextBox label="{prefix}Message template">{template}</TextBox>
	</div>
{/if}
{@render children?.()}
<p class="flex justify-between gap-4">
	<span class={LABEL}>Requested temperature</span>
	<span class={temperature === null ? 'text-fg-muted' : 'text-fg'}>{temperature ?? 'Not set'}</span>
</p>
