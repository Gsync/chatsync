<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SettingsDialog from '$lib/components/feature/Settings/SettingsDialog.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<SettingsDialog
	providers={data.providers}
	storedKeys={data.storedKeys}
	rubric={data.rubric}
	evalLimits={data.evalLimits}
	defaultEvalLimits={data.defaultEvalLimits}
	onChanged={invalidateAll}
	onClose={() => goto(resolve('/'), { replaceState: true })}
/>
