<script lang="ts">
	import Menu from '@lucide/svelte/icons/menu';
	import type { Snippet } from 'svelte';
	import type { ResolvedPathname } from '$app/types';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { getSidebarOpen, toggleSidebar } from '$lib/state/sidebar.svelte';

	interface Props {
		projectName: string;
		title: string;
		// The page this one was opened from. It is shown instead of the project's name.
		parent?: { label: string; href: ResolvedPathname };
		children?: Snippet;
	}

	let { projectName, title, parent, children }: Props = $props();

	let sidebarOpen = $derived(getSidebarOpen());
</script>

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
		{#if parent}
			<!-- The type makes the caller resolve() it. The rule can't see that through a prop. -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				href={parent.href}
				class="shrink-0 font-normal text-fg-muted hover:text-fg hover:underline"
			>
				{parent.label}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<span class="font-normal text-fg-muted">/</span>
			<span class="min-w-0 truncate" {title}>{title}</span>
		{:else}
			{#if !sidebarOpen}
				<span class="truncate font-normal text-fg-muted" title={projectName}>{projectName}</span>
				<span class="font-normal text-fg-muted">/</span>
			{/if}
			<span>{title}</span>
		{/if}
	</h1>
	{#if children}
		<div class="ml-auto flex items-center gap-2">
			{@render children()}
		</div>
	{/if}
</header>
