<script lang="ts">
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Dropdown from '$lib/components/ui/Dropdown.svelte';
	import { signOut } from '$lib/auth-client';
	import { resolve } from '$app/paths';

	let { user }: { user: { name: string } } = $props();

	let dropdownOpen = $state(false);

	let initials = $derived.by(() => {
		if (!user.name) return '??';
		const parts = user.name.trim().split(/\s+/);
		if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
		return user.name.slice(0, 2).toUpperCase();
	});

	async function handleSignOut() {
		await signOut();
		window.location.href = '/login';
	}
</script>

<div class="relative border-t border-zinc-700 p-3">
	<button
		data-dropdown
		onclick={() => (dropdownOpen = !dropdownOpen)}
		class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-zinc-800"
	>
		<Avatar {initials} size="sm" />
		<div class="flex-1 text-left">
			<div class="text-sm font-medium text-zinc-100">{user.name}</div>
		</div>
		<svg class="h-4 w-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" />
		</svg>
	</button>
	<Dropdown open={dropdownOpen} onClose={() => (dropdownOpen = false)}>
		<a
			href={resolve('/settings')}
			class="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-700"
		>
			<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
				/>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
				/>
			</svg>
			Settings
		</a>
		<button
			onclick={handleSignOut}
			class="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-700"
		>
			<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
				/>
			</svg>
			Sign out
		</button>
	</Dropdown>
</div>
