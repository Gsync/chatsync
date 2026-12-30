<script lang="ts">
	import type { UIMessage } from 'ai';
	import Globe from '@lucide/svelte/icons/globe';
	import { tick } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import {
		getMessages,
		getIsLoading,
		getSelectedModel,
		setSelectedModel,
		getAvailableModels,
		getModelsLoaded,
		getModelsFailed,
		getModelError,
		getPaneError,
		getFirstSavedMessageId,
		isPaneLocked,
		getLockedModelName,
		getPaneModelId,
		isTurnUnsaved,
		requestOtherValues,
		type MessageMetadata,
		type PaneId
	} from '$lib/state/chatStore.svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getVariableNames } from '$lib/state/chatSetup.svelte';
	import type { TestCaseSource } from '$lib/utils/dataset';
	import { findVariables, sortNames, variableFieldId } from '$lib/utils/variables';
	import MessageBubble from './MessageBubble.svelte';
	import ModelSelector from './ModelSelector.svelte';
	import ScoreBadge from './ScoreBadge.svelte';
	import UserMessage from './UserMessage.svelte';

	interface Props {
		paneId: PaneId;
		onSaveTestCase: (source: TestCaseSource) => void;
	}

	let { paneId, onSaveTestCase }: Props = $props();

	const LINK = 'font-medium text-accent-fg hover:underline';

	let messages = $derived.by(() => getMessages(paneId));
	let userMessageIds = $derived(messages.filter((m) => m.role === 'user').map((m) => m.id));
	let isLoading = $derived.by(() => getIsLoading(paneId));
	let model = $derived.by(() => getSelectedModel(paneId));
	let availableModels = $derived.by(() => getAvailableModels());
	let modelsLoaded = $derived.by(() => getModelsLoaded());
	let modelsFailed = $derived(getModelsFailed());
	let isLocked = $derived.by(() => isPaneLocked(paneId));
	let lockedModelName = $derived.by(() => getLockedModelName(paneId));
	let paneModelId = $derived(getPaneModelId(paneId));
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

	function handleModelChange(modelId: string) {
		setSelectedModel(paneId, modelId);
	}

	// Waits a frame, because a closing question can take focus back.
	async function focusFirstValue() {
		await tick();
		requestAnimationFrame(() => {
			const field = document.getElementById(variableFieldId(getVariableNames()[0]));
			if (!(field instanceof HTMLTextAreaElement)) return;
			field.focus();
			field.select();
		});
	}

	function startTestCase(message: UIMessage<MessageMetadata>) {
		const messageId = getFirstSavedMessageId();
		const template = message.metadata?.filled?.template;
		if (!messageId || !paneModelId || !lockedModelName) return;
		onSaveTestCase({
			messageId,
			modelId: paneModelId,
			modelName: lockedModelName,
			variableNames: sortNames(findVariables(template ?? ''))
		});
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

{#snippet noModel(projectId: string)}
	<div class="flex flex-col items-center gap-2 text-center text-sm text-pretty text-fg-muted">
		{#if availableModels.length === 0}
			<p>Chat needs at least two models.</p>
		{:else if availableModels.length === 1 && paneId !== 3}
			<p>Chat needs at least two models, and only one is available.</p>
			<a href={resolve('/projects/[projectId]/settings', { projectId })} class={LINK}>
				Add another model in Settings
			</a>
			<a href={resolve('/projects/[projectId]/datasets', { projectId })} class={LINK}>
				Run a dataset with {availableModels[0].name}
			</a>
		{:else}
			<p>
				No other model is left for this pane. Choose <b>Remove model</b>, or add another model in
				<a href={resolve('/projects/[projectId]/settings', { projectId })} class={LINK}>Settings</a
				>.
			</p>
		{/if}
	</div>
{/snippet}

<div class="relative flex h-full flex-col bg-canvas">
	<div class={isLocked && lockedModelName ? 'shrink-0' : 'absolute top-0 left-0 z-10'}>
		{#if isLocked && lockedModelName}
			<div
				class="flex w-fit flex-wrap items-center gap-x-2 gap-y-1 rounded-br-xl bg-raised px-3.5 py-2"
			>
				<span class="text-[13px] font-medium tracking-tight text-fg">
					{lockedModelName}
				</span>
				{#if paneModelId}
					<ScoreBadge modelId={paneModelId} />
				{/if}
			</div>
		{:else if availableModels.length === 0}
			<div class="relative p-3">
				{#if modelsLoaded}
					<a
						href={resolve('/projects/[projectId]/settings', {
							projectId: page.params.projectId!
						})}
						class="rounded-lg border border-line bg-raised px-3 py-1.5 text-sm text-fg-muted transition-colors hover:bg-hover hover:text-fg"
						>Add API keys in Settings</a
					>
				{:else}
					<span class="rounded-lg border border-line bg-raised px-3 py-1.5 text-sm text-fg-muted"
						>{modelsFailed ? 'Models unavailable' : 'Loading models...'}</span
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
			<div class="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-raised">
				<Globe class="h-6 w-6 text-accent-fg" />
			</div>
			{#if error}
				<p class="text-center text-sm text-danger-fg">
					{error}
				</p>
			{:else if paneError}
				<p class="text-center text-sm text-danger-fg">
					{paneError}
				</p>
			{:else if modelsLoaded && !model && !isLocked}
				{@render noModel(page.params.projectId!)}
			{:else}
				<p class="text-center text-sm text-fg-muted">
					Start typing to compare responses{model ? ` from ${model.name}` : ''}
				</p>
			{/if}
		</div>
	{:else}
		<div class="flex-1 overflow-y-auto p-4" bind:this={scrollEl} onscroll={handleScroll}>
			<div class="space-y-4">
				{#each messages as message (message.id)}
					{#if message.role === 'user'}
						<UserMessage
							{message}
							turnIndex={userMessageIds.indexOf(message.id)}
							isUnsaved={isTurnUnsaved(paneId, message.id)}
							canSave={getFirstSavedMessageId() !== null}
							onTryOther={() => requestOtherValues(focusFirstValue)}
							onSave={() => startTestCase(message)}
						/>
					{:else}
						<MessageBubble {message} />
					{/if}
				{/each}
				{#if showLoadingDots}
					<div class="flex gap-3">
						<div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hover">
							<Globe class="h-5 w-5 text-accent-fg" />
						</div>
						<div class="flex items-center gap-1.5">
							<span
								class="h-2.5 w-2.5 animate-bounce rounded-full bg-accent-fg [animation-delay:-0.3s]"
							></span>
							<span
								class="h-2.5 w-2.5 animate-bounce rounded-full bg-accent-fg [animation-delay:-0.15s]"
							></span>
							<span class="h-2.5 w-2.5 animate-bounce rounded-full bg-accent-fg"></span>
						</div>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
