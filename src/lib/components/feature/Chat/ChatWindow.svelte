<script lang="ts">
	import Globe from '@lucide/svelte/icons/globe';
	import Menu from '@lucide/svelte/icons/menu';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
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
	import Banner from '$lib/components/ui/Banner.svelte';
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

<div class="flex h-full flex-1 flex-col bg-canvas">
	<header class="flex flex-wrap items-center gap-3 border-b border-line-subtle px-4 py-3">
		<div
			class="overflow-hidden transition-all duration-300 {sidebarOpen
				? '-ml-3 w-0 opacity-0'
				: 'ml-0 w-8 opacity-100'}"
		>
			<IconButton onclick={toggleSidebar} aria-label="Open sidebar">
				<Menu class="h-5 w-5" />
			</IconButton>
		</div>
		<div class="flex items-center gap-2">
			<div class="flex h-5 w-5 items-center justify-center">
				<Globe class="h-5 w-5 text-accent-fg" />
			</div>
			<h1 class="text-lg font-medium text-fg">ChatSync</h1>
		</div>
		<span class="rounded bg-raised px-2 py-0.5 text-xs text-fg-muted">Compare Mode</span>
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
				{#if thirdPane}
					<Minus class="h-5 w-5" />
				{:else}
					<Plus class="h-5 w-5" />
				{/if}
				<span>{thirdPane ? 'Remove model' : 'Add model'}</span>
			</Button>
		</div>
	</header>

	{#if globalError}
		<Banner tone="danger">{globalError}</Banner>
	{/if}

	{#if evaluationError}
		<Banner tone="danger">{evaluationError}</Banner>
	{/if}

	{#if availability.warning}
		<Banner tone="warning">
			<p>{availability.warning}</p>
			<button
				type="button"
				onclick={startNewChat}
				class="cursor-pointer font-semibold underline underline-offset-3"
			>
				New chat
			</button>
		</Banner>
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
