<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import PageHeader from '$lib/components/feature/Sidebar/PageHeader.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import { getPrompts, getPromptsStatus, removePrompt } from '$lib/state/prompts.svelte';
	import type { Project, Prompt } from '$lib/types/database';
	import { formatErrorForUi } from '$lib/utils/apiClient';
	import { formatDay } from '$lib/utils/formatDay';
	import { EMPTY_PROMPT, type PromptDraft } from '$lib/utils/prompt';
	import PromptDialog from './PromptDialog.svelte';

	let { project }: { project: Project } = $props();

	let prompts = $derived(getPrompts());
	let status = $derived(getPromptsStatus());
	let draft = $state.raw<PromptDraft | null>(null);
	let deleting = $state.raw<Prompt | null>(null);
	let deleteError = $state<string | null>(null);
	let isDeleteRunning = $state(false);
	let newPromptButton = $state<HTMLElement>();
	// The button that asked for a delete is gone once it succeeds.
	let returnFocusTo = $state<HTMLElement>();

	function openForm(target: Prompt | null) {
		draft = {
			title: target ? 'Edit prompt' : 'New prompt',
			projectId: project.id,
			target,
			values: target ?? EMPTY_PROMPT,
			isCopied: false
		};
	}

	function askToDelete(prompt: Prompt) {
		deleteError = null;
		returnFocusTo = undefined;
		deleting = prompt;
	}

	async function confirmDelete() {
		if (!deleting || isDeleteRunning) return;
		isDeleteRunning = true;
		const result = await removePrompt(deleting);
		isDeleteRunning = false;
		if (!result.ok) {
			deleteError = formatErrorForUi(result.error);
			return;
		}
		returnFocusTo = newPromptButton;
		deleting = null;
		showToast('Prompt deleted', 'success');
	}
</script>

<main class="flex h-full min-w-0 flex-1 flex-col bg-canvas">
	<PageHeader projectName={project.name} title="Prompts">
		<Button
			onclick={() => openForm(null)}
			class="flex h-10 shrink-0 items-center gap-2"
			{@attach (node: HTMLElement) => {
				newPromptButton = node;
			}}
		>
			<Plus class="h-4 w-4" />
			New prompt
		</Button>
	</PageHeader>

	<div class="min-h-0 flex-1 overflow-y-auto p-4">
		{#if status === 'failed'}
			<p role="alert" class="text-sm text-danger-fg">Couldn't load prompts.</p>
		{:else if prompts.length > 0}
			<table class="w-full table-fixed text-left text-sm">
				<thead class="text-[13px] text-fg-muted">
					<tr class="border-b border-line-subtle">
						<th class="w-1/4 px-3 py-2 font-normal">Name</th>
						<th class="px-3 py-2 font-normal">Prompt</th>
						<th class="w-30 px-3 py-2 font-normal">Updated</th>
						<th class="w-28 px-3 py-2"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody>
					{#each prompts as prompt (prompt.id)}
						<tr class="border-b border-line-subtle">
							<td class="truncate px-3 py-2 text-fg" title={prompt.name}>{prompt.name}</td>
							<td class="truncate px-3 py-2 text-fg-muted">
								{prompt.systemPrompt || prompt.userMessage}
							</td>
							<td class="px-3 py-2 text-fg-muted">{formatDay(prompt.updatedAt)}</td>
							<td class="px-3 py-2">
								<div class="flex justify-end gap-1">
									<IconButton
										size="sm"
										onclick={() => openForm(prompt)}
										title="Edit {prompt.name}"
										aria-label="Edit {prompt.name}"
									>
										<Pencil class="h-4 w-4" />
									</IconButton>
									<IconButton
										size="sm"
										onclick={() => askToDelete(prompt)}
										title="Delete {prompt.name}"
										aria-label="Delete {prompt.name}"
									>
										<Trash2 class="h-4 w-4" />
									</IconButton>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else if status === 'ready'}
			<div class="flex flex-col items-center gap-1.5 pt-[20dvh] text-center text-sm">
				<h2 class="font-semibold text-fg">No saved prompts</h2>
				<p class="text-fg-muted">Create one here, or save one from the Playground.</p>
			</div>
		{/if}
	</div>
</main>

<PromptDialog {draft} onClose={() => (draft = null)} />

<ConfirmDialog
	open={deleting !== null}
	title="Delete prompt"
	message={deleting
		? `"${deleting.name}" will be permanently deleted. Chats that used it won't change.`
		: ''}
	error={deleteError}
	busy={isDeleteRunning}
	{returnFocusTo}
	onconfirm={confirmDelete}
	oncancel={() => (deleting = null)}
/>
