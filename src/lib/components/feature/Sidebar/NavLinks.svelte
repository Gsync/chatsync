<script lang="ts">
	import CirclePlay from '@lucide/svelte/icons/circle-play';
	import Database from '@lucide/svelte/icons/database';
	import FileText from '@lucide/svelte/icons/file-text';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import { resolve } from '$app/paths';
	import { closeSidebarOnPhone } from '$lib/state/sidebar.svelte';
	import type { ProjectSection } from '$lib/utils/project';

	let { projectId, section }: { projectId: string; section: ProjectSection } = $props();

	const links = [
		{
			id: 'playground',
			label: 'Playground',
			icon: MessageSquare,
			route: '/projects/[projectId]'
		},
		{ id: 'prompts', label: 'Prompts', icon: FileText, route: '/projects/[projectId]/prompts' },
		{ id: 'datasets', label: 'Datasets', icon: Database, route: '/projects/[projectId]/datasets' },
		{ id: 'runs', label: 'Runs', icon: CirclePlay, route: '/projects/[projectId]/runs' }
	] as const;
</script>

<nav aria-label="Project" class="space-y-1 px-3">
	{#each links as { id, label, icon: Icon, route } (id)}
		{@const isCurrent = id === section}
		<a
			href={resolve(route, { projectId })}
			aria-current={isCurrent ? 'page' : undefined}
			onclick={closeSidebarOnPhone}
			class="flex h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors md:h-9 {isCurrent
				? 'bg-raised text-fg'
				: 'text-fg-muted hover:bg-raised hover:text-fg'}"
		>
			<Icon class="h-4 w-4 {isCurrent ? 'text-accent-fg' : ''}" />
			{label}
		</a>
	{/each}
</nav>
