<script lang="ts">
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import type { Project } from '$lib/types/database';

	let { project }: { project: Project } = $props();
</script>

<main class="flex h-full min-w-0 flex-1 flex-col bg-canvas">
	<PageHeader projectName={project.name} title="Runs" />
	<p class="pt-[20dvh] text-center text-sm text-fg-muted">No runs</p>
</main>
