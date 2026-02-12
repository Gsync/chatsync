<script lang="ts">
	import { getSidebarOpen } from '$lib/state/sidebar.svelte';
	import SidebarHeader from './SidebarHeader.svelte';
	import NavLinks from './NavLinks.svelte';
	import ChatList from './ChatList.svelte';
	import UserMenu from './UserMenu.svelte';

	let { user }: { user: { id: string; name: string; email: string } } = $props();

	let sidebarOpen = $derived(getSidebarOpen());
</script>

<aside
	class="flex h-full flex-col bg-zinc-900 transition-all duration-300 {sidebarOpen
		? 'w-[280px]'
		: 'w-0 overflow-hidden'}"
>
	<SidebarHeader />
	<NavLinks />
	<ChatList />
	<UserMenu {user} />
</aside>
