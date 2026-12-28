<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';

	interface Props {
		initialName: string;
		submitLabel: string;
		error: string | null;
		saving: boolean;
		onSubmit: (name: string) => void;
		onCancel: () => void;
	}

	let { initialName, submitLabel, error, saving, onSubmit, onCancel }: Props = $props();

	const id = $props.id();
	const errorId = `${id}-error`;

	// The dialog removes this form when it closes, so each opening starts from initialName.
	// svelte-ignore state_referenced_locally
	let name = $state(initialName);

	// Waits a frame, because the menu that opened the dialog takes focus back as it closes.
	function focusOnOpen(input: HTMLInputElement) {
		requestAnimationFrame(() => input.focus());
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		onSubmit(name);
	}
</script>

<form onsubmit={submit} novalidate>
	<div class="p-5">
		<label for={id} class="mb-1.5 block text-[13px] text-fg-muted">Name</label>
		<Input
			{id}
			bind:value={name}
			autocomplete="off"
			aria-invalid={error !== null}
			aria-describedby={error ? errorId : undefined}
			class="h-11 md:h-10"
			{@attach focusOnOpen}
		/>
		{#if error}
			<p id={errorId} role="alert" class="mt-2 text-sm text-danger-fg">{error}</p>
		{/if}
	</div>
	<div class="flex justify-end gap-2 border-t border-line-subtle px-5 py-3">
		<Button
			variant="secondary"
			type="button"
			onclick={onCancel}
			disabled={saving}
			class="h-11 md:h-9"
		>
			Cancel
		</Button>
		<Button type="submit" disabled={saving} class="h-11 md:h-9">{submitLabel}</Button>
	</div>
</form>
