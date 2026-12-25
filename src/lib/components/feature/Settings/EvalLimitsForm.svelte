<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import type { EvalLimits, JudgeKind, SavedEvalLimits } from '$lib/utils/evaluationLimit';
	import SettingsSection from './SettingsSection.svelte';

	let {
		limits,
		defaults,
		onSaved
	}: {
		limits: EvalLimits;
		defaults: EvalLimits;
		onSaved: () => void;
	} = $props();

	const fields: { kind: JudgeKind; label: string; note?: string }[] = [
		{
			kind: 'local',
			label: 'Local judges',
			note: 'A higher limit uses more memory and may time out. The maximum is 32,000.'
		},
		{ kind: 'cloud', label: 'Cloud judges' }
	];

	let saved = $state<SavedEvalLimits>(untrack(() => customLimits(limits)));
	let draft = $state<SavedEvalLimits>(untrack(() => customLimits(limits)));
	let saving = $state(false);
	let error = $state<string | null>(null);

	export function hasUnsavedChanges(): boolean {
		return fields.some(({ kind }) => (draft[kind] ?? null) !== saved[kind]);
	}

	export function isSaving(): boolean {
		return saving;
	}

	function customLimits(current: EvalLimits): SavedEvalLimits {
		return {
			local: current.local === defaults.local ? null : current.local,
			cloud: current.cloud === defaults.cloud ? null : current.cloud
		};
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		saving = true;
		error = null;
		const result = await safeRequestJson<{ limits: EvalLimits }>('/api/settings/eval-limits', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(draft)
		});
		saving = false;
		if (!result.ok) {
			error = result.error.message;
			return;
		}
		saved = customLimits(result.data.limits);
		draft = customLimits(result.data.limits);
		onSaved();
	}
</script>

<form onsubmit={save} class="contents">
	<SettingsSection
		title="Evaluation limits"
		description="The longest chat a judge can evaluate, in tokens. Leave empty for the default."
	>
		{#if error}
			<div class="mb-3 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">{error}</div>
		{/if}

		<div class="divide-y divide-line-subtle border-b border-line-subtle">
			{#each fields as { kind, label, note } (kind)}
				{@const defaultLimit = defaults[kind].toLocaleString('en-US')}
				<div class="flex flex-wrap items-center justify-between gap-3 py-4">
					<div class="min-w-55 flex-1">
						<label for="eval-limit-{kind}" class="text-sm font-medium text-fg">{label}</label>
						<p id="eval-limit-{kind}-hint" class="mt-0.5 text-xs text-fg-muted">
							Default {defaultLimit}. {note}
						</p>
					</div>
					<!-- step="any" leaves range errors to the server, so they show in the banner. -->
					<div class="w-44">
						<Input
							id="eval-limit-{kind}"
							type="number"
							step="any"
							bind:value={draft[kind]}
							placeholder={defaultLimit}
							aria-describedby="eval-limit-{kind}-hint"
						/>
					</div>
				</div>
			{/each}
		</div>

		{#snippet footer()}
			<Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save limits'}</Button>
		{/snippet}
	</SettingsSection>
</form>
