<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import Star from '@lucide/svelte/icons/star';

	const links = [
		{ icon: 'search', label: 'Search chats' },
		{ icon: 'star', label: 'Starred' }
	];
</script>

<div class="space-y-1 px-3">
	{#each links as link (link.icon)}
		<button
			class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
		>
			{#if link.icon === 'search'}
				<Search class="h-4 w-4" />
			{:else if link.icon === 'star'}
				<Star class="h-4 w-4" />
			{/if}
			{link.label}
		</button>
	{/each}
</div>
