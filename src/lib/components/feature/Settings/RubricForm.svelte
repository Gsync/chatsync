<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { tick, untrack } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Select from '$lib/components/ui/Select.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import type { RubricCriterion } from '$lib/types/database';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import { rubricShares } from '$lib/utils/rubricShares';
	import SettingsSection from './SettingsSection.svelte';

	let { initialRubric }: { initialRubric: RubricCriterion[] } = $props();

	let rubric = $state<RubricCriterion[]>(untrack(() => initialRubric));
	let savedRubric = $state(untrack(() => serialize(initialRubric)));
	let shares = $derived(rubricShares(rubric));
	let rubricSaving = $state(false);
	let rubricError = $state<string | null>(null);

	export function hasUnsavedChanges(): boolean {
		return serialize(rubric) !== savedRubric;
	}

	export function isSaving(): boolean {
		return rubricSaving;
	}

	// Older rubrics can lack weight and mustPass, which the inputs then fill in.
	function serialize(criteria: RubricCriterion[]): string {
		return JSON.stringify(
			criteria.map(({ name, description, weight = 1, mustPass = false }) => [
				name,
				description,
				weight,
				mustPass
			])
		);
	}

	async function saveRubric() {
		const submitted = serialize(rubric);
		rubricSaving = true;
		rubricError = null;
		try {
			const res = await fetch('/api/settings/eval-rubric', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ rubric })
			});
			const result = await res.json();
			if (!result.ok) {
				rubricError = result.error?.message ?? 'Failed to save rubric';
			} else {
				savedRubric = submitted;
				showToast('Rubric saved', 'success');
			}
		} catch {
			rubricError = 'Failed to save rubric';
		} finally {
			rubricSaving = false;
		}
	}

	async function resetRubric() {
		rubricSaving = true;
		rubricError = null;
		const reset = await safeRequestJson('/api/settings/eval-rubric', { method: 'DELETE' });
		const result = reset.ok
			? await safeRequestJson<RubricCriterion[]>('/api/settings/eval-rubric')
			: reset;
		rubricSaving = false;
		if (!result.ok) {
			showToast(result.error.message, 'error');
			return;
		}
		if (!Array.isArray(result.data)) {
			showToast('Rubric was reset but could not be loaded. Refresh the page.', 'error');
			return;
		}
		rubric = result.data;
		savedRubric = serialize(result.data);
		showToast('Rubric reset to defaults', 'success');
	}

	// The dialog moves focus to its Close button when the focused control is removed.
	async function focusControl(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	function addCriterion() {
		if (rubric.length >= 8) return;
		rubric = [...rubric, { name: '', description: '', weight: 1, mustPass: false }];
		focusControl(`criterion-name-${rubric.length - 1}`);
	}

	function removeCriterion(i: number) {
		rubric = rubric.filter((_, idx) => idx !== i);
		const neighbour = Math.min(i, rubric.length - 1);
		focusControl(neighbour < 0 ? 'add-criterion' : `remove-criterion-${neighbour}`);
	}
</script>

<SettingsSection
	title="Evaluation rubric"
	description="Criteria used when judging model responses. Max 8. Changes apply to new evaluations."
>
	{#if rubricError}
		<div class="mb-3 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">
			{rubricError}
		</div>
	{/if}

	<div class="divide-y divide-line-subtle border-b border-line-subtle">
		{#each rubric as criterion, i (criterion)}
			{@const label = criterion.name.trim() || `criterion ${i + 1}`}
			<div class="flex flex-wrap items-center gap-x-5 gap-y-3 py-3.5">
				<div class="min-w-65 flex-1 space-y-1.5">
					<Input
						id="criterion-name-{i}"
						type="text"
						bind:value={criterion.name}
						placeholder="Criterion name"
						aria-label="Name of criterion {i + 1}"
						inputSize="sm"
					/>
					<Input
						type="text"
						bind:value={criterion.description}
						placeholder="Description (optional)"
						aria-label="Description for {label}"
						inputSize="sm"
						class="text-ellipsis"
					/>
				</div>
				<div class="flex items-center gap-3.5 text-sm text-fg-muted">
					<Select bind:value={criterion.weight} aria-label="Weight for {label}" selectSize="sm">
						<option value={1}>1x</option>
						<option value={2}>2x</option>
						<option value={3}>3x</option>
					</Select>
					<span class="w-20 text-xs whitespace-nowrap">{shares[i]}% of score</span>
					<label class="flex cursor-pointer items-center gap-2 whitespace-nowrap">
						<input
							type="checkbox"
							bind:checked={criterion.mustPass}
							aria-label="Must pass: {label}"
							class="h-4 w-4 accent-accent"
						/>
						Must pass
					</label>
					<IconButton
						id="remove-criterion-{i}"
						onclick={() => removeCriterion(i)}
						size="sm"
						aria-label="Remove {label}"
					>
						<X class="h-4 w-4" />
					</IconButton>
				</div>
			</div>
		{/each}
	</div>

	{#if rubric.length < 8}
		<Button id="add-criterion" onclick={addCriterion} variant="ghost" class="mt-3 -ml-4">
			+ Add criterion
		</Button>
	{/if}
	<p class="mt-2 text-xs text-fg-muted">
		Must pass: if this scores 2 or lower, the overall score can't be higher than it.
	</p>

	{#snippet footer()}
		<Button onclick={resetRubric} variant="ghost" disabled={rubricSaving}>Reset to defaults</Button>
		<Button onclick={saveRubric} disabled={rubricSaving}>
			{rubricSaving ? 'Saving…' : 'Save rubric'}
		</Button>
	{/snippet}
</SettingsSection>
