<script lang="ts">
	import { getSidebarOpen, setSidebarOpen, toggleSidebar } from '$lib/state/sidebar.svelte';
	import {
		getAvailableModels,
		getCurrentConversationId,
		getGlobalError,
		getSavedChatTexts,
		isThirdPaneActive,
		setThirdPaneActive,
		startNewChat,
		canToggleThirdPane
	} from '$lib/state/chatStore.svelte';
	import {
		getConversationJudgeModelId,
		closeDrawer,
		getEvalLimits,
		getEvaluationError,
		getLatestRun,
		isDrawerOpen
	} from '$lib/state/evaluation.svelte';
	import { estimateChatTokens } from '$lib/utils/evaluationLimit';
	import { getJudgeAvailability } from '$lib/utils/judgeAvailability';
	import Button from '$lib/components/ui/Button.svelte';
	import Drawer from '$lib/components/ui/Drawer.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import SplitView from './SplitView.svelte';
	import ChatPane from './ChatPane.svelte';
	import InputArea from './InputArea.svelte';
	import EvaluateButton from './EvaluateButton.svelte';
	import EvaluationDrawer from './EvaluationDrawer.svelte';

	let sidebarOpen = $derived(getSidebarOpen());
	let globalError = $derived(getGlobalError());
	let evaluationError = $derived(getEvaluationError());
	let conversationId = $derived(getCurrentConversationId());
	let thirdPane = $derived(isThirdPaneActive());
	let canToggle = $derived(canToggleThirdPane());
	let availability = $derived(
		getJudgeAvailability({
			inputTokens: estimateChatTokens(getSavedChatTexts()),
			limits: getEvalLimits(),
			models: getAvailableModels(),
			judgeModelId: getConversationJudgeModelId()
		})
	);
</script>

<div class="flex h-full flex-1 flex-col bg-zinc-950">
	<header class="flex flex-wrap items-center gap-3 border-b border-zinc-800 px-4 py-3">
		<div
			class="overflow-hidden transition-all duration-300 {sidebarOpen
				? '-ml-3 w-0 opacity-0'
				: 'ml-0 w-8 opacity-100'}"
		>
			<IconButton onclick={toggleSidebar} aria-label="Open sidebar">
				<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d="M4 6h16M4 12h16M4 18h16"
					/>
				</svg>
			</IconButton>
		</div>
		<div class="flex items-center gap-2">
			<div class="flex h-5 w-5 items-center justify-center">
				<svg class="h-5 w-5 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
					<path
						d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"
					/>
				</svg>
			</div>
			<h1 class="text-lg font-medium text-zinc-100">ChatSync</h1>
		</div>
		<span class="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">Compare Mode</span>
		<div class="ml-auto flex items-center gap-2">
			<EvaluateButton {availability} />
			<Button
				variant="secondary"
				onclick={() => {
					if (!thirdPane) setSidebarOpen(false);
					setThirdPaneActive(!thirdPane);
				}}
				disabled={!canToggle}
				title={thirdPane ? 'Remove model' : 'Add model'}
				class="flex h-10 shrink-0 items-center gap-2"
			>
				<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d={thirdPane ? 'M4 12h16' : 'M12 4v16m8-8H4'}
					/>
				</svg>
				<span>{thirdPane ? 'Remove model' : 'Add model'}</span>
			</Button>
		</div>
	</header>

	{#if globalError}
		<div class="border-b border-red-900/40 bg-red-950/30 px-4 py-2 text-sm text-red-200">
			{globalError}
		</div>
	{/if}

	{#if evaluationError}
		<div
			role="alert"
			class="border-b border-red-900/40 bg-red-950/30 px-4 py-2 text-sm text-red-200"
		>
			{evaluationError}
		</div>
	{/if}

	{#if availability.warning}
		<div
			role="status"
			class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-amber-900/40 bg-amber-950/30 px-4 py-2 text-sm text-amber-200"
		>
			<p>{availability.warning}</p>
			<button
				type="button"
				onclick={startNewChat}
				class="cursor-pointer font-semibold underline underline-offset-3"
			>
				New chat
			</button>
		</div>
	{/if}

	<div class="flex-1 overflow-hidden">
		<SplitView paneCount={thirdPane ? 3 : 2}>
			{#snippet left()}
				<ChatPane paneId={1} />
			{/snippet}
			{#snippet middle()}
				<ChatPane paneId={2} />
			{/snippet}
			{#snippet right()}
				{#if thirdPane}
					<ChatPane paneId={3} />
				{:else}
					<ChatPane paneId={2} />
				{/if}
			{/snippet}
		</SplitView>
	</div>

	<InputArea />
</div>

<Drawer
	open={isDrawerOpen() && conversationId !== null}
	title="Evaluation comparison"
	onClose={closeDrawer}
>
	{#if conversationId}
		<!-- A new run resets the drawer, so it shows that run and drops the loaded history. -->
		{#key getLatestRun()?.id}
			<EvaluationDrawer {conversationId} {availability} />
		{/key}
	{/if}
</Drawer>
