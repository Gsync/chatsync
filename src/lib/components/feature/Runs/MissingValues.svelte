<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import Select from '$lib/components/ui/Select.svelte';
	import Textarea from '$lib/components/ui/Textarea.svelte';
	import { keepFilled } from '$lib/utils/runSetup';
	import {
		listValueNames,
		type Addition,
		type Additions,
		type TestCaseInputs
	} from '$lib/utils/testCaseInputs';

	interface Props {
		names: string[];
		// As saved, without the additions.
		inputs: TestCaseInputs;
		additions: Additions;
		isSaving: boolean;
		canSave: boolean;
		onAdd: (name: string, addition: Addition | null) => void;
		onSave: () => void;
	}

	let { names, inputs, additions, isSaving, canSave, onAdd, onSave }: Props = $props();

	const id = $props.id();
	const LABEL = 'text-[13px] text-fg-muted';

	let sources = $derived(listValueNames(inputs));
	let hasContent = $derived(Object.keys(keepFilled(additions)).length > 0);

	// A variable can be called "constructor", which every object already has.
	function getAddition(name: string): Addition | null {
		return Object.hasOwn(additions, name) ? additions[name] : null;
	}

	function getSource(name: string): string {
		const addition = getAddition(name);
		return addition && 'source' in addition ? addition.source : '';
	}

	function getText(name: string): string {
		const addition = getAddition(name);
		return addition && 'text' in addition ? addition.text : '';
	}
</script>

<div class="flex flex-col gap-4 rounded-lg border border-line-subtle p-4">
	<p class={LABEL}>
		These values are used only while this dialog is open, unless you save them to the test case.
	</p>
	{#each names as name (name)}
		<fieldset class="flex min-w-0 flex-col gap-3">
			<legend class="mb-2 font-mono text-[13px] wrap-anywhere text-fg">{name}</legend>
			{#if sources.length > 0}
				<div class="flex flex-col gap-1.5">
					<label for="{id}-match-{name}" class={LABEL}>Match value</label>
					<Select
						id="{id}-match-{name}"
						bind:value={() => getSource(name), (source) => onAdd(name, source ? { source } : null)}
						disabled={isSaving}
						class="h-11 w-full md:h-10"
					>
						<option value="">Choose a value</option>
						{#each sources as source (source)}
							<option value={source}>{source}</option>
						{/each}
					</Select>
				</div>
			{/if}
			<div class="flex flex-col gap-1.5">
				<label for="{id}-add-{name}" class={LABEL}>Add value</label>
				<Textarea
					id="{id}-add-{name}"
					bind:value={() => getText(name), (text) => onAdd(name, { text })}
					rows={1}
					readonly={isSaving}
					class="block field-sizing-content max-h-60 min-h-9.5 w-full"
				/>
			</div>
		</fieldset>
	{/each}
	{#if hasContent}
		<Button variant="secondary" onclick={onSave} disabled={!canSave} class="h-11 self-start md:h-9">
			Save changes to test case
		</Button>
	{/if}
</div>
