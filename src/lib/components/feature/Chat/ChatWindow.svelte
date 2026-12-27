<script lang="ts">
	import Menu from '@lucide/svelte/icons/menu';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { getSidebarOpen, setSidebarOpen, toggleSidebar } from '$lib/state/sidebar.svelte';
	import {
		getAvailableModels,
		getCurrentConversationId,
		getGlobalError,
		getModelsFailed,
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
	import ReplaceTextDialog from './ReplaceTextDialog.svelte';
	import SetupButton from './SetupButton.svelte';
	import SetupPanel from './SetupPanel.svelte';

	const PANEL_ID = 'setup-panel';

	let { projectName }: { projectName: string } = $props();

	let setupButton = $state<HTMLElement>();
	let sidebarOpen = $derived(getSidebarOpen());
	let globalError = $derived(getGlobalError());
	let modelsFailed = $derived(getModelsFailed());
	let evaluationError = $derived(getEvaluationError());
	let conversationId = $derived(getCurrentConversationId());
	let thirdPane = $derived(isThirdPaneActive());
	let canToggle = $derived(canToggleThirdPane());
	let availability = $derived(
		getJudgeAvailability({
			chat: getSavedChatTexts(),
			limits: getEvalLimits(),
			models: getAvailableModels(),
			judgeModelId: getConversationJudgeModelId()
		})
	);
</script>

<div class="flex h-full min-w-0 flex-1 flex-col bg-canvas">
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
		<h1 class="flex min-w-40 flex-1 gap-2 text-base font-semibold text-fg">
			{#if !sidebarOpen}
				<span class="truncate font-normal text-fg-muted" title={projectName}>{projectName}</span>
				<span class="font-normal text-fg-muted">/</span>
			{/if}
			<span>Playground</span>
		</h1>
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
			<SetupButton
				panelId={PANEL_ID}
				attach={(node) => {
					setupButton = node;
				}}
			/>
		</div>
	</header>

	{#if globalError}
		<Banner tone="danger">{globalError}</Banner>
	{/if}

	{#if modelsFailed}
		<Banner tone="danger">Couldn't load models. Reload the page to try again.</Banner>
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

	<!-- The panel covers the panes only, so the message box stays in reach. -->
	<div class="relative flex-1 overflow-hidden">
		<SetupPanel id={PANEL_ID} trigger={setupButton} />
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

<ReplaceTextDialog />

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
