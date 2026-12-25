<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import EvalLimitsForm from '$lib/components/feature/Settings/EvalLimitsForm.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import type { RubricCriterion } from '$lib/types/database';
	import { rubricShares } from '$lib/utils/rubricShares';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let editingProvider: string | null = $state(null);
	let keyInput = $state('');
	let saving = $state(false);
	let confirmDelete: string | null = $state(null);
	let toastMessage: { text: string; type: 'success' | 'error' } | null = $state(null);
	let toastTimeout: ReturnType<typeof setTimeout> | null = null;

	let localProviders: Record<string, { configured: boolean; running: boolean; baseUrl: string | null }> = $state({});
	let localProvidersLoading = $state(true);

	// Rubric editor
	let rubric = $state<RubricCriterion[]>(data.rubric ?? []);
	let shares = $derived(rubricShares(rubric));
	let rubricSaving = $state(false);
	let rubricError = $state<string | null>(null);

	async function saveRubric() {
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
		try {
			await fetch('/api/settings/eval-rubric', { method: 'DELETE' });
			const res = await fetch('/api/settings/eval-rubric');
			const result = await res.json();
			if (result.ok) {
				rubric = result.data;
				showToast('Rubric reset to defaults', 'success');
			}
		} finally {
			rubricSaving = false;
		}
	}

	function addCriterion() {
		if (rubric.length >= 8) return;
		rubric = [...rubric, { name: '', description: '', weight: 1, mustPass: false }];
	}

	function removeCriterion(i: number) {
		rubric = rubric.filter((_, idx) => idx !== i);
	}

	const localProviderNames: Record<string, string> = {
		ollama: 'Ollama',
		lmstudio: 'LM Studio'
	};

	async function checkLocalProviders() {
		localProvidersLoading = true;
		try {
			const res = await fetch('/api/settings/local-providers');
			const result = await res.json();
			if (result.ok) localProviders = result.data;
		} catch {
			// silent fail
		} finally {
			localProvidersLoading = false;
		}
	}

	$effect(() => {
		checkLocalProviders();
	});

	function showToast(text: string, type: 'success' | 'error') {
		if (toastTimeout) clearTimeout(toastTimeout);
		toastMessage = { text, type };
		toastTimeout = setTimeout(
			() => {
				toastMessage = null;
			},
			type === 'success' ? 3000 : 5000
		);
	}

	function getStoredKey(providerType: string) {
		return data.storedKeys.find((k) => k.provider === providerType);
	}

	function startEditing(providerType: string) {
		editingProvider = providerType;
		keyInput = '';
	}

	function cancelEditing() {
		editingProvider = null;
		keyInput = '';
	}

	async function saveKey(providerType: string) {
		if (!keyInput.trim()) return;
		saving = true;
		try {
			const res = await fetch('/api/settings/api-keys', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ provider: providerType, apiKey: keyInput.trim() })
			});
			const result = await res.json();
			if (!result.ok) {
				showToast(result.error?.message || 'Failed to save key', 'error');
				return;
			}
			editingProvider = null;
			keyInput = '';
			showToast(
				result.data.verified ? 'Key saved and verified' : 'Key saved (unverified)',
				result.data.verified ? 'success' : 'success'
			);
			await invalidateAll();
		} catch {
			showToast('Failed to save key', 'error');
		} finally {
			saving = false;
		}
	}

	async function handleDelete(providerType: string) {
		try {
			const res = await fetch(`/api/settings/api-keys/${providerType}`, { method: 'DELETE' });
			const result = await res.json();
			if (!result.ok) {
				showToast(result.error?.message || 'Failed to delete key', 'error');
				return;
			}
			confirmDelete = null;
			showToast('Key deleted', 'success');
			await invalidateAll();
		} catch {
			showToast('Failed to delete key', 'error');
		}
	}

	function formatDate(date: string | Date) {
		return new Date(date).toLocaleDateString(undefined, {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		});
	}
</script>

<div class="min-h-screen bg-canvas px-4 py-8">
	<div class="mx-auto max-w-lg">
		<a
			href={resolve('/')}
			class="mb-6 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"
		>
			<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
			Back
		</a>

		<h2 class="mb-3 text-xl font-bold text-fg">Local Providers</h2>

		{#if localProvidersLoading}
			<p class="text-sm text-fg-subtle">Checking status...</p>
		{:else}
			<div class="space-y-3">
				{#each Object.entries(localProviders) as [key, status]}
					<div class="rounded-lg border border-line-subtle bg-surface p-4">
						<div class="flex items-center justify-between">
							<div>
								<h3 class="text-sm font-medium text-fg">{localProviderNames[key] ?? key}</h3>
								{#if status.baseUrl}
									<p class="mt-0.5 text-xs text-fg-subtle">{status.baseUrl}</p>
								{/if}
							</div>
							<div class="flex items-center gap-2">
								{#if !status.configured}
									<span class="inline-flex items-center gap-1.5 text-xs text-fg-subtle">
										<span class="h-2 w-2 rounded-full bg-fg-subtle"></span>
										Not configured
									</span>
								{:else if status.running}
									<span class="inline-flex items-center gap-1.5 text-xs text-accent-fg">
										<span class="h-2 w-2 rounded-full bg-accent-fg"></span>
										Running
									</span>
								{:else}
									<span class="inline-flex items-center gap-1.5 text-xs text-danger-fg">
										<span class="h-2 w-2 rounded-full bg-danger-fg"></span>
										Not running
									</span>
								{/if}
								<IconButton
									onclick={checkLocalProviders}
									size="sm"
									aria-label="Refresh status"
									title="Refresh status"
								>
									<svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
									</svg>
								</IconButton>
							</div>
						</div>
					</div>
				{/each}
			</div>
		{/if}

		<h1 class="mb-6 mt-8 text-xl font-bold text-fg">API Keys</h1>

		{#if toastMessage}
			<div
				class="fixed bottom-6 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg border border-line px-4 py-2 text-sm shadow-lg {toastMessage.type ===
				'success'
					? 'bg-accent-surface text-accent-fg'
					: 'bg-danger-surface text-danger-fg'}"
			>
				{toastMessage.text}
			</div>
		{/if}

		<div class="space-y-3">
			{#each data.providers as provider (provider.type)}
				{@const stored = getStoredKey(provider.type)}
				<div class="rounded-lg border border-line-subtle bg-surface p-4">
					<div class="flex items-center justify-between">
						<div>
							<h3 class="text-sm font-medium text-fg">{provider.displayName}</h3>
							{#if stored}
								<p class="mt-1 text-xs text-fg-muted">
									****{stored.last4} &middot; Added {formatDate(stored.createdAt)}
								</p>
							{:else}
								<p class="mt-1 text-xs text-fg-subtle">Not configured</p>
							{/if}
						</div>
						<div class="flex gap-2">
							{#if editingProvider !== provider.type}
								<Button onclick={() => startEditing(provider.type)} variant="ghost" size="sm">
									{stored ? 'Update' : 'Add'}
								</Button>
								{#if stored}
									{#if confirmDelete === provider.type}
										<Button onclick={() => handleDelete(provider.type)} variant="danger" size="sm">
											Confirm
										</Button>
										<Button onclick={() => (confirmDelete = null)} variant="ghost" size="sm">
											Cancel
										</Button>
									{:else}
										<Button
											onclick={() => (confirmDelete = provider.type)}
											variant="dangerGhost"
											size="sm"
										>
											Delete
										</Button>
									{/if}
								{/if}
							{/if}
						</div>
					</div>

					{#if editingProvider === provider.type}
						<div class="mt-3 flex gap-2">
							<Input
								type="text"
								bind:value={keyInput}
								placeholder="Enter API key"
								class="flex-1"
							/>
							<Button onclick={() => saveKey(provider.type)} disabled={saving || !keyInput.trim()}>
								{saving ? 'Saving...' : 'Save'}
							</Button>
							<Button onclick={cancelEditing} variant="ghost">
								Cancel
							</Button>
						</div>
					{/if}
				</div>
			{/each}
		</div>

		<h2 class="mb-3 mt-8 text-xl font-bold text-fg">Evaluation Rubric</h2>
		<p class="mb-3 text-sm text-fg-muted">
			Criteria used when judging model responses. Max 8. Changes apply to new evaluations.
		</p>

		{#if rubricError}
			<div class="mb-3 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">{rubricError}</div>
		{/if}

		<div class="space-y-2">
			{#each rubric as criterion, i}
				{@const label = criterion.name.trim() || `criterion ${i + 1}`}
				<div class="flex gap-2 rounded-lg border border-line-subtle bg-surface p-3">
					<div class="flex-1 space-y-1.5">
						<Input
							type="text"
							bind:value={criterion.name}
							placeholder="Criterion name"
							inputSize="sm"
						/>
						<Input
							type="text"
							bind:value={criterion.description}
							placeholder="Description (optional)"
							inputSize="sm"
						/>
						<div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-muted">
							<label class="flex items-center gap-2">
								Weight
								<select
									bind:value={criterion.weight}
									aria-label="Weight for {label}"
									class="rounded border border-line bg-raised px-2 py-1 text-sm text-fg focus:border-accent-fg focus:outline-none"
								>
									<option value={1}>1x</option>
									<option value={2}>2x</option>
									<option value={3}>3x</option>
								</select>
							</label>
							<span class="text-xs text-fg-subtle">{shares[i]}% of score</span>
							<label class="flex items-center gap-2">
								<input
									type="checkbox"
									bind:checked={criterion.mustPass}
									aria-label="Must pass: {label}"
									class="h-4 w-4 accent-accent"
								/>
								Must pass
							</label>
						</div>
					</div>
					<IconButton
						onclick={() => removeCriterion(i)}
						size="sm"
						class="self-start"
						aria-label="Remove criterion"
					>
						<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
						</svg>
					</IconButton>
				</div>
			{/each}
		</div>

		<p class="mt-3 text-xs text-fg-subtle">
			Must pass: if this scores 2 or lower, the overall score can't be higher than it.
		</p>

		<div class="mt-3 flex flex-wrap gap-2">
			{#if rubric.length < 8}
				<Button onclick={addCriterion} variant="ghost">
					+ Add criterion
				</Button>
			{/if}
			<Button onclick={saveRubric} disabled={rubricSaving}>
				{rubricSaving ? 'Saving…' : 'Save rubric'}
			</Button>
			<Button onclick={resetRubric} variant="ghost" disabled={rubricSaving}>
				Reset to defaults
			</Button>
		</div>

		<EvalLimitsForm
			limits={data.evalLimits}
			defaults={data.defaultEvalLimits}
			onSaved={() => showToast('Evaluation limits saved', 'success')}
		/>
	</div>
</div>
