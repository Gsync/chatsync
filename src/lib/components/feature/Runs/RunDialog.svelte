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

	// Settings must not open on top of this dialog. With unsaved work, the prompt dialog cancels the
	// navigation, and closing this one would lose that work.
	beforeNavigate(() => {
		if (!form?.hasUnsavedPrompt()) onClose();
	});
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
