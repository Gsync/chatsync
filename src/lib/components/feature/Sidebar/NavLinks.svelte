<script lang="ts">
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import { resolve } from '$app/paths';
	import { closeSidebarOnPhone } from '$lib/state/sidebar.svelte';

	let { projectId }: { projectId: string } = $props();
</script>

<nav aria-label="Project" class="px-3">
	<a
		href={resolve('/projects/[projectId]', { projectId })}
		aria-current="page"
		onclick={closeSidebarOnPhone}
		class="flex h-11 items-center gap-2.5 rounded-lg bg-raised px-2.5 text-sm font-medium text-fg md:h-9"
	>
		<MessageSquare class="h-4 w-4 text-accent-fg" />
		Playground
	</a>
</nav>
