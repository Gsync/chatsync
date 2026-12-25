<script lang="ts">
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SettingsDialog from '$lib/components/feature/Settings/SettingsDialog.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let openedFromChat = false;

	afterNavigate(({ from }) => {
		openedFromChat = from?.route.id === '/(chat)';
	});

	function close() {
		if (openedFromChat) {
			history.back();
			return;
		}
		goto(resolve('/'), { replaceState: true });
	}
</script>

<SettingsDialog
	providers={data.providers}
	storedKeys={data.storedKeys}
	rubric={data.rubric}
	evalLimits={data.evalLimits}
	defaultEvalLimits={data.defaultEvalLimits}
	onChanged={invalidateAll}
	onClose={close}
/>
