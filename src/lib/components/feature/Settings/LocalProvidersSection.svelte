<script lang="ts">
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { onMount } from 'svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import { safeRequestJson } from '$lib/utils/apiClient';
	import SettingsSection from './SettingsSection.svelte';

	type LocalProviderStatus = { configured: boolean; running: boolean; baseUrl: string | null };

	let { onRefreshed }: { onRefreshed: () => Promise<void> } = $props();

	const localProviderNames: Record<string, string> = {
		ollama: 'Ollama',
		lmstudio: 'LM Studio'
	};

	let localProviders = $state<Record<string, LocalProviderStatus>>({});
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function checkLocalProviders(): Promise<boolean> {
		loading = true;
		error = null;
		const result = await safeRequestJson<Record<string, LocalProviderStatus>>(
			'/api/settings/local-providers'
		);
		loading = false;
		if (!result.ok) {
			error = result.error.message;
			return false;
		}
		localProviders = result.data;
		return true;
	}

	async function refresh() {
		if (await checkLocalProviders()) await onRefreshed();
	}

	onMount(checkLocalProviders);

	function statusOf({ configured, running }: LocalProviderStatus) {
		if (!configured) return { label: 'Not configured', text: 'text-fg-muted', dot: 'bg-fg-muted' };
		if (running) return { label: 'Running', text: 'text-accent-fg', dot: 'bg-accent-fg' };
		return { label: 'Not running', text: 'text-danger-fg', dot: 'bg-danger-fg' };
	}
</script>

<SettingsSection
	title="Local providers"
	description="Models running on your own machine. No API key needed."
>
	{#snippet action()}
		<IconButton
			onclick={refresh}
			disabled={loading}
			size="sm"
			class="shrink-0"
			aria-label="Refresh status"
			title="Refresh status"
		>
			<RefreshCw class="h-4 w-4" />
		</IconButton>
	{/snippet}

	{#if loading}
		<p class="text-sm text-fg-muted">Checking status...</p>
	{:else if error}
		<div class="rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger-fg">{error}</div>
	{:else}
		<div class="divide-y divide-line-subtle border-b border-line-subtle">
			{#each Object.entries(localProviders) as [key, provider] (key)}
				{@const status = statusOf(provider)}
				<div class="flex items-center justify-between gap-3 py-4">
					<div class="min-w-0">
						<h3 class="text-sm font-medium text-fg">{localProviderNames[key] ?? key}</h3>
						{#if provider.baseUrl}
							<p class="mt-0.5 text-xs break-all text-fg-muted">{provider.baseUrl}</p>
						{/if}
					</div>
					<span class="inline-flex shrink-0 items-center gap-2 text-sm {status.text}">
						<span class="h-2 w-2 rounded-full {status.dot}"></span>
						{status.label}
					</span>
				</div>
			{/each}
		</div>
	{/if}
</SettingsSection>
