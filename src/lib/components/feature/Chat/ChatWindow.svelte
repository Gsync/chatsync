<script lang="ts">
	import { getSidebarOpen, toggleSidebar } from '$lib/state/sidebar.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import SplitView from './SplitView.svelte';
	import ChatPane from './ChatPane.svelte';
	import InputArea from './InputArea.svelte';

	let sidebarOpen = $derived(getSidebarOpen());
</script>

<div class="flex h-full flex-1 flex-col bg-zinc-950">
	<header class="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
		{#if !sidebarOpen}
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
		{/if}
		<h1 class="text-lg font-medium text-zinc-100">ChatSync</h1>
		<span class="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">Compare Mode</span>
	</header>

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
