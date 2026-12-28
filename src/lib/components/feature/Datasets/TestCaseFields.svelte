<script lang="ts">
	import type { Snippet } from 'svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import type { TestCaseErrors } from '$lib/utils/dataset';

	interface Props {
		name: string;
		note: string;
		errors: TestCaseErrors;
		saving: boolean;
		// Shown between the two fields.
		children?: Snippet;
	}

	let { name = $bindable(), note = $bindable(), errors, saving, children }: Props = $props();

	const id = $props.id();

	// Waits a frame, because the control that opened the dialog can take focus back.
	function focusOnOpen(input: HTMLInputElement) {
		requestAnimationFrame(() => input.focus());
	}
</script>

<div>
	<label for="{id}-name" class="mb-1.5 block text-[13px] text-fg-muted">Name</label>
	<Input
		id="{id}-name"
		bind:value={name}
		autocomplete="off"
		readonly={saving}
		class="read-only:bg-canvas"
		aria-invalid={errors.name !== undefined}
		aria-describedby={errors.name ? `${id}-name-error` : undefined}
		{@attach focusOnOpen}
	/>
	{#if errors.name}
		<p id="{id}-name-error" role="alert" class="mt-1.5 text-[13px] text-danger-fg">
			{errors.name}
		</p>
	{/if}
</div>

{@render children?.()}

<div>
	<label for="{id}-note" class="mb-1.5 block text-[13px] text-fg-muted">Note (optional)</label>
	<Textarea
		id="{id}-note"
		bind:value={note}
		rows={3}
		readonly={saving}
		aria-invalid={errors.note !== undefined}
		aria-describedby="{id}-note-help {errors.note ? `${id}-note-error` : ''}"
		class="block field-sizing-content max-h-50 min-h-20 w-full"
	/>
	{#if errors.note}
		<p id="{id}-note-error" role="alert" class="mt-1.5 text-[13px] text-danger-fg">
			{errors.note}
		</p>
	{/if}
	<p id="{id}-note-help" class="mt-1.5 text-[13px] text-fg-muted">
		What should a good reply do? Never sent to a model.
	</p>
</div>
