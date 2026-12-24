<script lang="ts">
	import Markdown from 'svelte-exmarkdown';
	import type { Plugin } from 'svelte-exmarkdown';
	import rehypeHighlight from 'rehype-highlight';
	import remarkGfm from 'remark-gfm';
	import remarkJsonCodeBlocks from '$lib/utils/remarkJsonCodeBlocks';
	import 'highlight.js/styles/github-dark.min.css';
	import type { UIMessage } from 'ai';
	import type { MessageMetadata } from '$lib/state/chatStore.svelte';
	import ScoreBadge from './ScoreBadge.svelte';
	import EvaluateButton from './EvaluateButton.svelte';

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
		isPrimaryPane?: boolean;
		userMessageId?: string;
		isUnsaved?: boolean;
		conversationId?: string;
		paneIndex?: number;
		allPanesComplete?: boolean;
		activePaneCount?: number;
	}

	let {
		message,
		isPrimaryPane = false,
		userMessageId = '',
		isUnsaved = false,
		conversationId = '',
		paneIndex = 0,
		allPanesComplete = false,
		activePaneCount = 2
	}: Props = $props();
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
			<div class="inline-block rounded-2xl bg-emerald-600 px-4 py-2 text-white">
				{content}
			</div>
			{#if isUnsaved}
				<p class="mt-1 text-right text-xs text-zinc-500">Not saved</p>
			{/if}
		</div>
	</div>
{:else if isError}
	<div class="flex justify-center">
		<div
			class="max-w-[85%] rounded-lg border border-red-900/40 bg-red-950/40 px-3 py-2 text-center text-sm text-red-200"
		>
			{content}
		</div>
	</div>
{:else}
	<div>
		<div class="prose prose-base max-w-none text-zinc-400 prose-invert">
			<Markdown md={content} {plugins} />
		</div>
		{#if userMessageId}
			<ScoreBadge messageId={userMessageId} {paneIndex} />
		{/if}

		{#if !isStreaming && message.metadata && !message.metadata.isError}
			<div class="mt-2 flex flex-wrap gap-3 text-sm text-green-500">
				{#if message.metadata.ttftMs !== undefined}
					<span class="flex items-center gap-1">
						<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M13 10V3L4 14h7v7l9-11h-7z"
							/>
						</svg>
						TTFT: {formatLatency(message.metadata.ttftMs)}
					</span>
				{/if}
				{#if message.metadata.totalLatencyMs !== undefined}
					<span class="flex items-center gap-1">
						<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						Total: {formatLatency(message.metadata.totalLatencyMs)}
					</span>
				{/if}
				{#if message.metadata.inputTokens !== undefined}
					<span class="flex items-center gap-1">
						<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M7 16l-4-4m0 0l4-4m-4 4h18"
							/>
						</svg>
						In: {message.metadata.inputTokens.toLocaleString()}
					</span>
				{/if}
				{#if message.metadata.outputTokens !== undefined}
					<span class="flex items-center gap-1">
						<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M17 8l4 4m0 0l-4 4m4-4H3"
							/>
						</svg>
						Out: {message.metadata.outputTokens.toLocaleString()}
					</span>
				{/if}
				<button
					onclick={copyToClipboard}
					class="flex cursor-pointer items-center gap-1 text-zinc-500 transition-colors hover:text-zinc-300"
					title="Copy to clipboard"
				>
					{#if copied}
						<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M5 13l4 4L19 7"
							/>
						</svg>
						Copied!
					{:else}
						<svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
							/>
						</svg>
						Copy
					{/if}
				</button>

				{#if isPrimaryPane && userMessageId && conversationId}
					<EvaluateButton
						messageId={userMessageId}
						{conversationId}
						{allPanesComplete}
						{activePaneCount}
					/>
				{/if}
			</div>
		{/if}
	</div>
{/if}
