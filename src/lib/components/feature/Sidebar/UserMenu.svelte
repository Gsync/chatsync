<script lang="ts">
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Settings from '@lucide/svelte/icons/settings';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Dropdown from '$lib/components/ui/Dropdown.svelte';
	import DropdownItem from '$lib/components/ui/DropdownItem.svelte';
	import { signOut } from '$lib/auth-client';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	let { user }: { user: { name: string } } = $props();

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

<div class="relative border-t border-line p-3">
	<Dropdown>
		{#snippet trigger({ props })}
			<button
				{...props}
				class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-raised"
			>
				<Avatar {initials} size="sm" />
				<div class="flex-1 text-left">
					<div class="text-sm font-medium text-fg">{user.name}</div>
				</div>
				<ChevronUp class="h-4 w-4 text-fg-muted" />
			</button>
		{/snippet}
		<DropdownItem
			href={resolve('/projects/[projectId]/settings', { projectId: page.params.projectId! })}
		>
			<Settings class="h-4 w-4" />
			Settings
		</DropdownItem>
		<DropdownItem onSelect={handleSignOut}>
			<LogOut class="h-4 w-4" />
			Sign out
		</DropdownItem>
	</Dropdown>
</div>
