<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { afterNavigate, goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import Dropdown from '$lib/components/ui/Dropdown.svelte';
	import DropdownItem from '$lib/components/ui/DropdownItem.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import { createProject, deleteProject, renameProject } from '$lib/services/projects';
	import { listRuns } from '$lib/services/runs';
	import { getConversations, isProjectBusy } from '$lib/state/chatStore.svelte';
	import { getDatasets, getDatasetsStatus } from '$lib/state/datasets.svelte';
	import { getPrompts, getPromptsStatus } from '$lib/state/prompts.svelte';
	import NameForm from './NameForm.svelte';
	import type { Project } from '$lib/types/database';
	import { formatErrorForUi, type ApiClientError } from '$lib/utils/apiClient';
	import { getDeleteBlockedReason, getDeleteMessage, parseProjectName } from '$lib/utils/project';

	let { project, projects }: { project: Project; projects: Project[] } = $props();

	let dialog = $state<'create' | 'rename' | 'delete' | null>(null);
	let error = $state<string | null>(null);
	let saving = $state(false);
	// Set on opening, because another project can open before the dialog closes.
	let targetId = '';
	let deleteMessage = $state('');
	let triggerElement = $state<HTMLElement>();

	let deleteBlockedReason = $derived(
		getDeleteBlockedReason({ projectCount: projects.length, isBusy: isProjectBusy() })
	);

	function open(next: typeof dialog) {
		error = null;
		targetId = project.id;
		dialog = next;
	}

	async function askToDelete() {
		const { id } = project;
		// Not the list in state, which can be old and stays when a reload fails.
		const runs = await listRuns(id);
		if (project.id !== id || dialog) return;
		if (!runs.ok) {
			showToast("Couldn't check this project's runs. Try again.", 'error');
			return;
		}
		// The user can send a message during the wait.
		if (deleteBlockedReason) {
			showToast(deleteBlockedReason, 'error');
			return;
		}
		deleteMessage = getDeleteMessage({
			name: project.name,
			chatCount: getConversations().length,
			promptCount: getPromptsStatus() === 'ready' ? getPrompts().length : null,
			datasetCount: getDatasetsStatus() === 'ready' ? getDatasets().length : null,
			runCount: runs.data.length,
			hasActiveRun: runs.data.some(({ status }) => status === 'running')
		});
		open('delete');
	}

	function close() {
		if (!saving) dialog = null;
	}

	afterNavigate(close);

	async function run(action: () => Promise<string | null>) {
		if (saving) return;
		saving = true;
		error = await action();
		saving = false;
		if (!error) dialog = null;
	}

	// These messages are written for the user, so they are shown without a request ID.
	function describe(failure: ApiClientError): string {
		const isExpected = failure.status === 400 || failure.status === 409;
		return isExpected ? failure.message : formatErrorForUi(failure);
	}

	async function create(name: string): Promise<string | null> {
		const result = await createProject(name);
		if (!result.ok) return describe(result.error);
		await goto(resolve('/projects/[projectId]', { projectId: result.data.id }));
		return null;
	}

	async function rename(name: string): Promise<string | null> {
		const result = await renameProject(targetId, name);
		if (!result.ok) return describe(result.error);
		await invalidate('app:projects');
		return null;
	}

	async function remove(): Promise<string | null> {
		if (deleteBlockedReason) return deleteBlockedReason;
		const result = await deleteProject(targetId);
		if (!result.ok) return describe(result.error);
		await goto(resolve('/projects/[projectId]', { projectId: result.data.nextProjectId }), {
			replaceState: true
		});
		showToast('Project deleted', 'success');
		// Hovering over the next project preloads its data, which can still list the deleted one.
		invalidate('app:projects');
		return null;
	}

	function submitName(value: string) {
		const parsed = parseProjectName(value);
		if (!parsed.ok) {
			error = parsed.message;
			return;
		}
		run(() => (dialog === 'create' ? create(parsed.name) : rename(parsed.name)));
	}
</script>

<div class="px-3">
	<Dropdown side="bottom">
		{#snippet trigger({ props })}
			<button
				{...props}
				bind:this={triggerElement}
				title={project.name}
				class="flex h-11 w-full cursor-pointer items-center gap-2 rounded-lg border border-line px-2.5 text-left text-sm font-medium text-fg transition-colors hover:bg-raised md:h-10"
			>
				<span class="sr-only">Project:</span>
				<span class="min-w-0 flex-1 truncate">{project.name}</span>
				<ChevronsUpDown class="h-4 w-4 shrink-0 text-fg-muted" />
			</button>
		{/snippet}
		<div class="max-h-[min(20rem,40dvh)] overflow-y-auto">
			{#each projects as { id, name } (id)}
				<DropdownItem href={resolve('/projects/[projectId]', { projectId: id })}>
					<Check class="h-4 w-4 shrink-0 {id === project.id ? '' : 'invisible'}" />
					<span class="min-w-0 flex-1 truncate" title={name}>{name}</span>
					{#if id === project.id}
						<span class="sr-only">(open)</span>
					{/if}
				</DropdownItem>
			{/each}
		</div>
		<div role="separator" class="my-1 border-t border-line"></div>
		<DropdownItem onSelect={() => open('create')}>
			<Plus class="h-4 w-4 shrink-0" />
			New project
		</DropdownItem>
		<DropdownItem onSelect={() => open('rename')}>
			<Pencil class="h-4 w-4 shrink-0" />
			Rename project
		</DropdownItem>
		<DropdownItem tone="danger" disabled={deleteBlockedReason !== null} onSelect={askToDelete}>
			<Trash2 class="h-4 w-4 shrink-0" />
			<span>
				Delete project
				{#if deleteBlockedReason}
					<span class="block text-xs text-fg-muted">{deleteBlockedReason}</span>
				{/if}
			</span>
		</DropdownItem>
	</Dropdown>
</div>

<Modal
	open={dialog === 'create' || dialog === 'rename'}
	title={dialog === 'rename' ? 'Rename project' : 'New project'}
	size="sm"
	onClose={close}
	returnFocusTo={triggerElement}
>
	<NameForm
		initialName={dialog === 'rename' ? project.name : ''}
		submitLabel={dialog === 'rename' ? 'Rename' : 'Create'}
		{error}
		{saving}
		onSubmit={submitName}
		onCancel={close}
	/>
</Modal>

<ConfirmDialog
	open={dialog === 'delete'}
	title="Delete project"
	message={deleteMessage}
	{error}
	busy={saving}
	returnFocusTo={triggerElement}
	onconfirm={() => run(remove)}
	oncancel={close}
/>
