<script lang="ts">
	import { getSidebarOpen, setSidebarOpen, toggleSidebar } from '$lib/state/sidebar.svelte';
	import {
		getGlobalError,
		isThirdPaneActive,
		setThirdPaneActive,
		canToggleThirdPane
	} from '$lib/state/chatStore.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import SplitView from './SplitView.svelte';
	import ChatPane from './ChatPane.svelte';
	import InputArea from './InputArea.svelte';

	let sidebarOpen = $derived(getSidebarOpen());
	let globalError = $derived(getGlobalError());
	let thirdPane = $derived(isThirdPaneActive());
	let canToggle = $derived(canToggleThirdPane());
</script>

<div class="flex h-full flex-1 flex-col bg-zinc-950">
	<header class="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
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
		<h1 class="text-lg font-medium text-zinc-100">ChatSync</h1>
		<span class="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">Compare Mode</span>
		<button
			type="button"
			onclick={() => { if (!thirdPane) setSidebarOpen(false); setThirdPaneActive(!thirdPane); }}
			disabled={!canToggle}
			title={thirdPane ? 'Remove chat window' : 'New chat window'}
			class="ml-auto flex h-6 w-6 items-center justify-center rounded text-md font-medium transition-colors
				{canToggle
				? 'cursor-pointer bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100'
				: 'cursor-not-allowed bg-zinc-900 text-zinc-600'}"
		>
			{thirdPane ? '−' : '+'}
		</button>
	</header>

	{#if globalError}
		<div class="border-b border-red-900/40 bg-red-950/30 px-4 py-2 text-sm text-red-200">
			{globalError}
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
