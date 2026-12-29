<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import Modal from '$lib/components/ui/Modal.svelte';
	import type { Dataset, Project } from '$lib/types/database';
	import RunForm from './RunForm.svelte';

	interface Props {
		project: Project;
		dataset: Dataset;
		open: boolean;
		onClose: () => void;
	}

	let { project, dataset, open, onClose }: Props = $props();

	let form = $state<ReturnType<typeof RunForm>>();

	// Settings must not open on top of this dialog.
	beforeNavigate(() => onClose());
</script>

<Modal
	{open}
	title="Run dataset: {dataset.name}"
	size="lg"
	{onClose}
	onEscape={(event) => form?.takeEscape(event)}
>
	{#if open}
		<RunForm bind:this={form} {project} {dataset} {onClose} />
	{/if}
</Modal>
