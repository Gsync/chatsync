<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import Clock from '@lucide/svelte/icons/clock';
	import Copy from '@lucide/svelte/icons/copy';
	import Zap from '@lucide/svelte/icons/zap';
	import Markdown from 'svelte-exmarkdown';
	import type { Plugin } from 'svelte-exmarkdown';
	import rehypeHighlight from 'rehype-highlight';
	import remarkGfm from 'remark-gfm';
	import remarkJsonCodeBlocks from '$lib/utils/remarkJsonCodeBlocks';
	import 'highlight.js/styles/github-dark.min.css';
	import type { UIMessage } from 'ai';
	import type { MessageMetadata } from '$lib/state/chatStore.svelte';

	const plugins: Plugin[] = [
		{
			remarkPlugin: [remarkGfm]
		},
		{
			remarkPlugin: [remarkJsonCodeBlocks]
		},
		{
			rehypePlugin: [rehypeHighlight, { detect: true }]
		}
	];

	interface Props {
		message: UIMessage<MessageMetadata>;
		isUnsaved?: boolean;
	}

	let { message, isUnsaved = false }: Props = $props();
	let isUser = $derived(message.role === 'user');
	let isError = $derived(!!message.metadata?.isError);

	// Extract text content from parts
	let content = $derived(
		message.parts
			?.filter((p): p is { type: 'text'; text: string } => p.type === 'text')
			.map((p) => p.text)
			.join('') ?? ''
	);

	// Check if still streaming (no finish metadata yet for assistant)
	let isStreaming = $derived(
		message.role === 'assistant' && !message.metadata?.totalLatencyMs && !message.metadata?.isError
	);

	function formatLatency(ms: number): string {
		if (ms < 1000) return `${ms}ms`;
		return `${(ms / 1000).toFixed(2)}s`;
	}

	let copied = $state(false);

	async function copyToClipboard() {
		await navigator.clipboard.writeText(content);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

{#if isUser}
	<div class="flex justify-end">
		<div class="max-w-[85%]">
			<div
				class="inline-block rounded-2xl bg-accent px-4 py-2 wrap-anywhere whitespace-pre-wrap text-white"
			>
				{content}
			</div>
			{#if isUnsaved}
				<p class="mt-1 text-right text-xs text-fg-subtle">Not saved</p>
			{/if}
		</div>
	</div>
{:else if isError}
	<div class="flex justify-center">
		<div
			class="max-w-[85%] rounded-lg border border-danger-fg/20 bg-danger-surface px-3 py-2 text-center text-sm text-danger-fg"
		>
			{content}
		</div>
	</div>
{:else}
	<div>
		<div class="prose prose-base max-w-none text-fg-muted prose-invert">
			<Markdown md={content} {plugins} />
		</div>

		{#if message.metadata?.isTemperatureDropped}
			<p class="mt-2 text-sm text-fg-muted">
				This model doesn't support temperature, so its default was used.
			</p>
		{/if}

		{#if message.metadata?.finishReason === 'length'}
			<p class="mt-2 text-sm text-fg-muted">Reply was cut off</p>
		{/if}

		{#if !isStreaming && message.metadata && !message.metadata.isError}
			<div class="mt-2 flex flex-wrap gap-3 text-sm text-accent-fg">
				{#if message.metadata.ttftMs !== undefined}
					<span class="flex items-center gap-1">
						<Zap class="h-3 w-3" />
						TTFT: {formatLatency(message.metadata.ttftMs)}
					</span>
				{/if}
				{#if message.metadata.totalLatencyMs !== undefined}
					<span class="flex items-center gap-1">
						<Clock class="h-3 w-3" />
						Total: {formatLatency(message.metadata.totalLatencyMs)}
					</span>
				{/if}
				{#if message.metadata.inputTokens !== undefined}
					<span class="flex items-center gap-1">
						<ArrowLeft class="h-3 w-3" />
						In: {message.metadata.inputTokens.toLocaleString()}
					</span>
				{/if}
				{#if message.metadata.outputTokens !== undefined}
					<span class="flex items-center gap-1">
						<ArrowRight class="h-3 w-3" />
						Out: {message.metadata.outputTokens.toLocaleString()}
					</span>
				{/if}
				<button
					onclick={copyToClipboard}
					class="flex cursor-pointer items-center gap-1 text-fg-subtle transition-colors hover:text-fg"
					title="Copy to clipboard"
				>
					{#if copied}
						<Check class="h-3 w-3" />
						Copied!
					{:else}
						<Copy class="h-3 w-3" />
						Copy
					{/if}
				</button>
			</div>
		{/if}
	</div>
{/if}
