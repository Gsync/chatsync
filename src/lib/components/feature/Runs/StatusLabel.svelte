<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleStop from '@lucide/svelte/icons/circle-stop';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Minus from '@lucide/svelte/icons/minus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import {
		countErrors,
		RESULT_STATUS_LABELS,
		RUN_STATUS_LABELS,
		type ResultStatus,
		type RunStatus
	} from '$lib/utils/run';

	// The errors are those of a completed run.
	let { status, errors = 0 }: { status: RunStatus | ResultStatus; errors?: number } = $props();

	const labels = { ...RUN_STATUS_LABELS, ...RESULT_STATUS_LABELS };
	// "Completed" and "Done" stay neutral, because green would read as a good reply.
	const styles = {
		running: { icon: LoaderCircle, text: 'text-accent-fg', tint: 'motion-safe:animate-spin' },
		completed: { icon: CircleCheck, text: 'text-fg', tint: 'text-fg-muted' },
		done: { icon: Check, text: 'text-fg', tint: 'text-fg-muted' },
		failed: { icon: CircleAlert, text: 'text-danger-fg', tint: '' },
		error: { icon: CircleAlert, text: 'text-danger-fg', tint: '' },
		interrupted: { icon: TriangleAlert, text: 'text-warning-fg', tint: '' },
		stopped: { icon: CircleStop, text: 'text-fg', tint: 'text-fg-muted' },
		waiting: { icon: CircleDashed, text: 'text-fg-muted', tint: '' },
		not_run: { icon: Minus, text: 'text-fg-muted', tint: '' }
	};

	let style = $derived(styles[status]);
</script>

<span class="inline-flex items-center gap-1.5 whitespace-nowrap {style.text}">
	<style.icon class="h-4 w-4 shrink-0 {style.tint}" aria-hidden="true" />
	{labels[status]}{#if status === 'completed' && errors > 0}
		&nbsp;· <span class="text-danger-fg">{countErrors(errors)}</span>
	{/if}
</span>
