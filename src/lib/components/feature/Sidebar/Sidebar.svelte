<script lang="ts">
	import { getSidebarOpen, setSidebarOpen } from '$lib/state/sidebar.svelte';
	import type { Project } from '$lib/types/database';
	import SidebarHeader from './SidebarHeader.svelte';
	import ProjectSwitcher from './ProjectSwitcher.svelte';
	import NavLinks from './NavLinks.svelte';
	import ChatList from './ChatList.svelte';
	import UserMenu from './UserMenu.svelte';

	interface Props {
		user: { id: string; name: string; email: string };
		project: Project;
		projects: Project[];
	}

	let { user, project, projects }: Props = $props();

	let sidebarOpen = $derived(getSidebarOpen());
</script>

{#if sidebarOpen}
	<button
		type="button"
		tabindex="-1"
		aria-label="Close sidebar"
		onclick={() => setSidebarOpen(false)}
		class="fixed inset-0 z-20 bg-black/50 md:hidden"
	></button>
{/if}

<aside
	inert={!sidebarOpen}
	class="fixed inset-y-0 left-0 z-30 flex h-full shrink-0 flex-col bg-surface transition-all duration-300 md:static {sidebarOpen
		? 'w-[280px] md:w-64'
		: 'w-0 overflow-hidden'}"
>
	<SidebarHeader />
	<div class="space-y-3.5">
		<ProjectSwitcher {project} {projects} />
		<NavLinks projectId={project.id} />
	</div>
	<ChatList />
	<UserMenu {user} />
</aside>
