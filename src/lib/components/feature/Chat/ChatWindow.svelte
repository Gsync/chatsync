<script lang="ts">
	import { getSidebarOpen, toggleSidebar } from '$lib/state/sidebar.svelte';
	import { getGlobalError } from '$lib/state/chatStore.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import SplitView from './SplitView.svelte';
	import ChatPane from './ChatPane.svelte';
	import InputArea from './InputArea.svelte';

	let sidebarOpen = $derived(getSidebarOpen());
	let globalError = $derived(getGlobalError());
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
	</header>

	{#if globalError}
		<div class="border-b border-red-900/40 bg-red-950/30 px-4 py-2 text-sm text-red-200">
			{globalError}
		</div>
	{/if}

	<div class="flex-1 overflow-hidden">
		<SplitView>
			{#snippet left()}
				<ChatPane paneId={1} />
			{/snippet}
			{#snippet right()}
				<ChatPane paneId={2} />
			{/snippet}
		</SplitView>
	</div>

	<InputArea />
</div>
