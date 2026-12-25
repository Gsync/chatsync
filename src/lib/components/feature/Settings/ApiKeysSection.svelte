<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { showToast } from '$lib/components/ui/toast';
	import SettingsSection from './SettingsSection.svelte';

	let {
		providers,
		storedKeys,
		onChanged
	}: {
		providers: { type: string; displayName: string }[];
		storedKeys: { provider: string; last4: string; createdAt: string | Date }[];
		onChanged: () => Promise<void>;
	} = $props();

	let editingProvider: string | null = $state(null);
	let keyInput = $state('');
	let saving = $state(false);
	let confirmDelete: string | null = $state(null);

	export function hasUnsavedChanges(): boolean {
		return editingProvider !== null && keyInput.trim() !== '';
	}

	function getStoredKey(providerType: string) {
		return storedKeys.find((k) => k.provider === providerType);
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
				'success'
			);
			await onChanged();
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
			await onChanged();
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

<SettingsSection
	title="API keys"
	description="Keys are stored encrypted. Only the last 4 characters are shown."
>
	<div class="divide-y divide-line-subtle border-b border-line-subtle">
		{#each providers as provider (provider.type)}
			{@const stored = getStoredKey(provider.type)}
			<div class="py-4">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h3 class="text-sm font-medium text-fg">{provider.displayName}</h3>
						<p class="mt-0.5 text-xs text-fg-muted">
							{#if stored}
								****{stored.last4} &middot; Added {formatDate(stored.createdAt)}
							{:else}
								Not configured
							{/if}
						</p>
					</div>
					{#if editingProvider !== provider.type}
						<div class="flex gap-2">
							{#if confirmDelete === provider.type}
								<Button onclick={() => (confirmDelete = null)} variant="ghost">Cancel</Button>
								<Button onclick={() => handleDelete(provider.type)} variant="danger">Confirm</Button
								>
							{:else}
								{#if stored}
									<Button onclick={() => (confirmDelete = provider.type)} variant="dangerGhost">
										Delete
									</Button>
								{/if}
								<Button onclick={() => startEditing(provider.type)} variant="secondary">
									{stored ? 'Update' : 'Add'}
								</Button>
							{/if}
						</div>
					{/if}
				</div>

				{#if editingProvider === provider.type}
					<div class="mt-3 flex flex-wrap justify-end gap-2">
						<div class="w-full md:w-auto md:flex-1">
							<Input
								type="text"
								bind:value={keyInput}
								placeholder="Enter API key"
								aria-label="{provider.displayName} API key"
							/>
						</div>
						<Button onclick={cancelEditing} variant="ghost">Cancel</Button>
						<Button onclick={() => saveKey(provider.type)} disabled={saving || !keyInput.trim()}>
							{saving ? 'Saving...' : 'Save'}
						</Button>
					</div>
				{/if}
			</div>
		{/each}
	</div>
</SettingsSection>
