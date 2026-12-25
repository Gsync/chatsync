<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import type { EvalLimits, JudgeKind, SavedEvalLimits } from '$lib/utils/evaluationLimit';

	let {
		limits,
		defaults,
		onSaved
	}: {
		limits: EvalLimits;
		defaults: EvalLimits;
		onSaved: () => void;
	} = $props();

	const fields: { kind: JudgeKind; label: string }[] = [
		{ kind: 'local', label: 'Local judges' },
		{ kind: 'cloud', label: 'Cloud judges' }
	];

	let draft = $state<SavedEvalLimits>(untrack(() => customLimits(limits)));
	let saving = $state(false);
	let error = $state<string | null>(null);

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
		draft = customLimits(result.data.limits);
		onSaved();
	}
</script>

<h2 class="mt-8 mb-3 text-xl font-bold text-fg">Evaluation limits</h2>
<p class="mb-3 text-sm text-fg-muted">
	The longest chat a judge can evaluate, in tokens. Leave empty for the default.
</p>

{#if error}
	<div class="mb-3 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">{error}</div>
{/if}

<form onsubmit={save}>
	<div class="space-y-2">
		{#each fields as { kind, label } (kind)}
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
				<label for="eval-limit-{kind}" class="w-24 text-sm text-fg-muted">{label}</label>
				<!-- step="any" leaves range errors to the server, so they show in the banner. -->
				<div class="w-32">
					<Input
						id="eval-limit-{kind}"
						type="number"
						step="any"
						inputSize="sm"
						bind:value={draft[kind]}
						aria-describedby="eval-limit-{kind}-default"
					/>
				</div>
				<span id="eval-limit-{kind}-default" class="text-xs text-fg-subtle">
					Default {defaults[kind].toLocaleString('en-US')}
				</span>
			</div>
		{/each}
	</div>
	<p class="mt-3 text-xs text-fg-subtle">
		A higher local limit uses more memory and may time out. The maximum is 32,000.
	</p>
	<Button type="submit" disabled={saving} class="mt-3">
		{saving ? 'Saving…' : 'Save limits'}
	</Button>
</form>
