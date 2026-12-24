<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import {
		getMessages,
		getIsLoading,
		getSelectedModel,
		setSelectedModel,
		getAvailableModels,
		getModelsLoaded,
		getModelError,
		getPaneError,
		isPaneLocked,
		getLockedModelName,
		getTurnMessageIds,
		getCurrentConversationId,
		getActivePaneIds,
		isTurnUnsaved,
		type PaneId
	} from '$lib/state/chatStore.svelte';
	import { getDrawerMessageId, closeDrawer } from '$lib/state/evaluation.svelte';
	import { resolve } from '$app/paths';
	import MessageBubble from './MessageBubble.svelte';
	import ModelSelector from './ModelSelector.svelte';
	import EvaluationDrawer from './EvaluationDrawer.svelte';

	interface Props {
		paneId: PaneId;
	}

	let { paneId }: Props = $props();

	let messages = $derived.by(() => getMessages(paneId));
	let isLoading = $derived.by(() => getIsLoading(paneId));
	let model = $derived.by(() => getSelectedModel(paneId));
	let availableModels = $derived.by(() => getAvailableModels());
	let modelsLoaded = $derived.by(() => getModelsLoaded());
	let isLocked = $derived.by(() => isPaneLocked(paneId));
	let lockedModelName = $derived.by(() => getLockedModelName(paneId));
	let modelsByProvider = $derived.by(() => {
		const grouped = new SvelteMap<string, typeof availableModels>();
		for (const m of availableModels) {
			let label: string;
			if (m.provider === 'openrouter' && m.group) {
				const vendor = m.group.charAt(0).toUpperCase() + m.group.slice(1);
				label = `Openrouter / ${vendor}`;
			} else {
				label = m.provider.charAt(0).toUpperCase() + m.provider.slice(1);
			}
			if (!grouped.has(label)) grouped.set(label, []);
			grouped.get(label)!.push(m);
		}
		return grouped;
	});
	let showEmptyState = $derived(messages.length === 0 && !isLoading);
	let error = $derived.by(() => getModelError(paneId));
	let paneError = $derived.by(() => getPaneError(paneId));
	let lastMessageEmpty = $derived(
		messages.length > 0 &&
			messages[messages.length - 1]?.parts?.every((p) => p.type !== 'text' || !p.text)
	);
	let showLoadingDots = $derived(isLoading && lastMessageEmpty);

	let isPrimaryPane = $derived(paneId === 1);
	let turnMessageIds = $derived(getTurnMessageIds());
	let conversationId = $derived(getCurrentConversationId() ?? '');
	let activePaneCount = $derived(getActivePaneIds().length);
	let allPanesComplete = $derived(!isLoading);
	let drawerMessageId = $derived(getDrawerMessageId());

	// Pair each message with its DB user messageId (for badge + evaluate)
	let messagePairs = $derived.by(() => {
		let userTurnIdx = -1;
		let isUnsaved = false;
		return messages.map((m) => {
			if (m.role === 'user') {
				isUnsaved = isTurnUnsaved(paneId, m.id);
				if (!isUnsaved) userTurnIdx++;
			}
			const userMessageId = isUnsaved ? '' : (turnMessageIds[userTurnIdx] ?? '');
			return { message: m, userMessageId, isUnsaved };
		});
	});

	let paneIndex = $derived(paneId - 1);

	function handleModelChange(modelId: string) {
		setSelectedModel(paneId, modelId);
	}

	let scrollEl = $state<HTMLElement | undefined>(undefined);
	let userScrolledUp = false;

	function handleScroll() {
		if (!scrollEl) return;
		const { scrollTop, scrollHeight, clientHeight } = scrollEl;
		userScrolledUp = scrollHeight - scrollTop - clientHeight > 50;
	}

	$effect(() => {
		const lastMsg = messages.at(-1);
		if (lastMsg?.role === 'user') {
			userScrolledUp = false;
		}
		if (!userScrolledUp && scrollEl) {
			scrollEl.scrollTop = scrollEl.scrollHeight;
		}
	});
</script>

<div class="relative flex h-full flex-col bg-zinc-950">
	<div class="absolute top-0 left-0 z-10">
		{#if isLocked && lockedModelName}
			<div class="flex items-center gap-2 rounded-br-xl bg-zinc-800 px-3.5 py-2">
				<div class="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/15">
					<svg class="h-3 w-3 text-emerald-400" fill="currentColor" viewBox="0 0 24 24">
						<path
							d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"
						/>
					</svg>
				</div>
				<span class="text-[13px] font-medium tracking-tight text-zinc-200">
					{lockedModelName}
				</span>
			</div>
		{:else if availableModels.length === 0}
			<div class="relative p-3">
				{#if modelsLoaded}
					<a
						href={resolve('/settings')}
						class="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300"
						>Add API keys in Settings</a
					>
				{:else}
					<span
						class="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm text-zinc-400"
						>Loading models...</span
					>
				{/if}
			</div>
		{:else}
			<div class="relative p-3">
				<ModelSelector
					{modelsByProvider}
					selectedModelId={model?.id ?? ''}
					onSelect={handleModelChange}
				/>
			</div>
		{/if}
	</div>

	{#if showEmptyState}
		<div class="flex flex-1 flex-col items-center justify-center p-8">
			<div class="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800">
				<svg class="h-6 w-6 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
					<path
						d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"
					/>
				</svg>
			</div>
			{#if error}
				<p class="text-center text-sm text-red-400">
					{error}
				</p>
			{:else if paneError}
				<p class="text-center text-sm text-red-400">
					{paneError}
				</p>
			{:else}
				<p class="text-center text-sm text-zinc-400">
					Start typing to compare responses{model ? ` from ${model.name}` : ''}
				</p>
			{/if}
		</div>
	{:else}
		<div class="flex-1 overflow-y-auto p-4" bind:this={scrollEl} onscroll={handleScroll}>
			<div class="space-y-4">
				{#each messagePairs as { message, userMessageId, isUnsaved } (message.id)}
					<MessageBubble
						{message}
						{isPrimaryPane}
						{userMessageId}
						{isUnsaved}
						{conversationId}
						{paneIndex}
						{allPanesComplete}
						{activePaneCount}
					/>
				{/each}
				{#if showLoadingDots}
					<div class="flex gap-3">
						<div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-700">
							<svg class="h-5 w-5 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
								<path
									d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"
								/>
							</svg>
						</div>
						<div class="flex items-center gap-1.5">
							<span
								class="h-2.5 w-2.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.3s]"
							></span>
							<span
								class="h-2.5 w-2.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.15s]"
							></span>
							<span class="h-2.5 w-2.5 animate-bounce rounded-full bg-emerald-500"></span>
						</div>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

{#if isPrimaryPane && drawerMessageId && conversationId}
	<EvaluationDrawer messageId={drawerMessageId} {conversationId} />
{/if}
