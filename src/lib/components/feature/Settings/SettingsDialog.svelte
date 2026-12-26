<script lang="ts">
	import Gauge from '@lucide/svelte/icons/gauge';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Scale from '@lucide/svelte/icons/scale';
	import Search from '@lucide/svelte/icons/search';
	import Server from '@lucide/svelte/icons/server';
	import type { ComponentProps } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import type { RubricCriterion } from '$lib/types/database';
	import type { EvalLimits } from '$lib/utils/evaluationLimit';
	import ApiKeysSection from './ApiKeysSection.svelte';
	import EvalLimitsForm from './EvalLimitsForm.svelte';
	import LocalProvidersSection from './LocalProvidersSection.svelte';
	import RubricForm from './RubricForm.svelte';

	let {
		providers,
		storedKeys,
		rubric,
		evalLimits,
		defaultEvalLimits,
		onChanged,
		onClose
	}: ComponentProps<typeof ApiKeysSection> & {
		rubric: RubricCriterion[];
		evalLimits: EvalLimits;
		defaultEvalLimits: EvalLimits;
		onClose: () => void;
	} = $props();

	const sections = [
		{
			id: 'keys',
			label: 'API keys',
			keywords: 'deepseek openrouter google gemini openai cloud provider',
			icon: KeyRound,
			startsGroup: false
		},
		{
			id: 'local',
			label: 'Local providers',
			keywords: 'ollama lm studio status running',
			icon: Server,
			startsGroup: false
		},
		{
			id: 'rubric',
			label: 'Evaluation rubric',
			keywords: 'criteria criterion weight must pass judge score',
			icon: Scale,
			startsGroup: true
		},
		{
			id: 'limits',
			label: 'Evaluation limits',
			keywords: 'tokens local cloud judges maximum',
			icon: Gauge,
			startsGroup: false
		}
	];

	let active = $state('keys');
	let query = $state('');
	let matches = $derived(
		sections.filter(({ label, keywords }) =>
			`${label} ${keywords}`.toLowerCase().includes(query.trim().toLowerCase())
		)
	);

	let apiKeysSection: ApiKeysSection;
	let rubricForm: RubricForm;
	let limitsForm: EvalLimitsForm;
	let confirmingDiscard = $state(false);
	let saveRunning = $state(false);
	let discarding = false;

	// Closing and the browser's Back button both navigate, so this covers every way out.
	beforeNavigate((navigation) => {
		if (discarding || navigation.willUnload) return;
		const sectionForms = [apiKeysSection, rubricForm, limitsForm];
		if (!sectionForms.some((form) => form.hasUnsavedChanges())) return;
		navigation.cancel();
		saveRunning = sectionForms.some((form) => form.isSaving());
		confirmingDiscard = true;
	});

	function discard() {
		discarding = true;
		onClose();
	}

	function panelClass(id: string) {
		return active === id ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'hidden';
	}

	async function limitsSaved() {
		showToast('Evaluation limits saved', 'success');
		await onChanged();
	}
</script>

<Modal open title="Settings" {onClose}>
	<p class="border-b border-line-subtle px-6 py-2 text-sm text-fg-muted">
		These settings apply to all your projects.
	</p>
	<div class="flex min-h-0 flex-1 flex-col md:flex-row">
		<nav
			aria-label="Settings sections"
			class="flex shrink-0 gap-1 overflow-x-auto border-b border-line-subtle px-3 py-2 md:w-58 md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-r md:border-b-0 md:p-4"
		>
			<div class="relative mb-2 hidden md:block">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fg-muted"
				/>
				<Input
					type="search"
					bind:value={query}
					placeholder="Search"
					aria-label="Search settings"
					class="pl-10"
				/>
			</div>
			{#each matches as { id, label, icon: Icon, startsGroup }, i (id)}
				{#if startsGroup && i > 0}
					<div class="mx-3 my-2 hidden border-t border-line-subtle md:block"></div>
				{/if}
				<button
					type="button"
					onclick={() => (active = id)}
					aria-current={active === id}
					class="flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm whitespace-nowrap transition-colors hover:bg-raised hover:text-fg md:h-10 {active ===
					id
						? 'bg-raised font-medium text-fg'
						: 'text-fg-muted'}"
				>
					<Icon class="h-4.5 w-4.5" />
					{label}
				</button>
			{:else}
				<p class="px-3 py-2 text-sm text-fg-muted">No matching settings</p>
			{/each}
		</nav>

		<!-- Sections stay mounted while hidden, so switching between them keeps unsaved edits. -->
		<div class={panelClass('keys')}>
			<ApiKeysSection bind:this={apiKeysSection} {providers} {storedKeys} {onChanged} />
		</div>
		<div class={panelClass('local')}>
			<LocalProvidersSection onRefreshed={onChanged} />
		</div>
		<div class={panelClass('rubric')}>
			<RubricForm bind:this={rubricForm} initialRubric={rubric} />
		</div>
		<div class={panelClass('limits')}>
			<EvalLimitsForm
				bind:this={limitsForm}
				limits={evalLimits}
				defaults={defaultEvalLimits}
				onSaved={limitsSaved}
			/>
		</div>
	</div>
</Modal>

<ConfirmDialog
	open={confirmingDiscard}
	title={saveRunning ? 'A save is still running' : 'Discard unsaved changes?'}
	message={saveRunning
		? "Closing settings won't stop it. Any other unsaved changes will be lost."
		: "Your changes in settings haven't been saved."}
	confirmLabel={saveRunning ? 'Close anyway' : 'Discard'}
	cancelLabel="Keep editing"
	onconfirm={discard}
	oncancel={() => (confirmingDiscard = false)}
/>
