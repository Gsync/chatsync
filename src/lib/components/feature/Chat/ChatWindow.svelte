<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { closePanel, isPanelCovering, isPanelOpen } from '$lib/state/chatSetup.svelte';
	import { setSidebarOpen } from '$lib/state/sidebar.svelte';
	import {
		getAvailableModels,
		getCurrentConversationId,
		getGlobalError,
		getModelsFailed,
		getNotes,
		getSavedChatTexts,
		isThirdPaneActive,
		setThirdPaneActive,
		requestNewChat,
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
	import type { Project } from '$lib/types/database';
	import type { TestCaseSource } from '$lib/utils/dataset';
	import { getJudgeAvailability } from '$lib/utils/judgeAvailability';
	import SaveTestCaseDialog from '$lib/components/feature/Datasets/SaveTestCaseDialog.svelte';
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import Banner from '$lib/components/ui/Banner.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Drawer from '$lib/components/ui/Drawer.svelte';
	import SplitView from './SplitView.svelte';
	import ChatPane from './ChatPane.svelte';
	import InputArea from './InputArea.svelte';
	import EvaluateButton from './EvaluateButton.svelte';
	import EvaluationDrawer from './EvaluationDrawer.svelte';
	import SetupButton from './SetupButton.svelte';
	import SetupPanel from './SetupPanel.svelte';
	import { PLAYGROUND_ID } from './focusPlayground';

	const PANEL_ID = 'setup-panel';

	let { project, isVisible }: { project: Project; isVisible: boolean } = $props();

	let setupButton = $state<HTMLElement>();
	let messageArea = $state<HTMLElement>();
	let isCovered = $derived(isPanelCovering());
	let source = $state.raw<TestCaseSource | null>(null);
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

	function onSaveTestCase(next: TestCaseSource) {
		source = next;
	}
</script>

<main
	id={PLAYGROUND_ID}
	tabindex="-1"
	aria-label="Playground"
	class="h-full min-w-0 flex-1 flex-col bg-canvas focus:outline-none {isVisible
		? 'flex'
		: 'hidden'}"
>
	<PageHeader projectName={project.name} title="Playground">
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
	</PageHeader>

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
				onclick={requestNewChat}
				class="cursor-pointer font-semibold underline underline-offset-3"
			>
				New chat
			</button>
		</Banner>
	{/if}

	<!-- The panel is as tall as this. The message box sits beside it, or behind it in a narrow window. -->
	<div class="relative flex min-h-0 flex-1 flex-col">
		<SetupPanel id={PANEL_ID} projectId={project.id} trigger={setupButton} beside={messageArea} />
		<!-- The panel can hide a control in the panes, so the keyboard focus must not enter them behind it. -->
		<div class="min-h-0 flex-1 overflow-hidden" inert={isCovered} onfocusin={closePanel}>
			<SplitView paneCount={thirdPane ? 3 : 2}>
				{#snippet left()}
					<ChatPane paneId={1} {onSaveTestCase} />
				{/snippet}
				{#snippet middle()}
					<ChatPane paneId={2} {onSaveTestCase} />
				{/snippet}
				{#snippet right()}
					{#if thirdPane}
						<ChatPane paneId={3} {onSaveTestCase} />
					{:else}
						<ChatPane paneId={2} {onSaveTestCase} />
					{/if}
				{/snippet}
			</SplitView>
		</div>
		<div
			bind:this={messageArea}
			inert={isCovered}
			class={isPanelOpen() ? 'min-[68.75rem]:mr-105' : ''}
		>
			<InputArea />
		</div>
	</div>
</main>

<!-- Outside main, which is hidden on other pages. Text that appears together with its container often
     isn't announced. -->
<div class="sr-only" role="status">
	{#if isVisible}
		{#each getNotes() as { text } (text)}<p>{text}</p>{/each}
	{/if}
</div>

<!-- An evaluation can finish while another page is open. -->
<Drawer
	open={isVisible && isDrawerOpen() && conversationId !== null}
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

<SaveTestCaseDialog projectId={project.id} {source} onClose={() => (source = null)} />
