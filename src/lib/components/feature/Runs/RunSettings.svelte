<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Select from '$lib/components/ui/Select.svelte';
	import {
		getAvailableModels,
		getModelsFailed,
		getModelsLoaded
	} from '$lib/state/chatStore.svelte';
	import type { Prompt, TestCaseSummary } from '$lib/types/database';
	import { PROVIDER_DISPLAY_NAMES } from '$lib/types/models';
	import { TEMPERATURE_INVALID } from '$lib/utils/chatSettings';
	import { usesTestCase } from '$lib/utils/run';
	import {
		describeUnusedVariables,
		explainMisfit,
		isSetupTemperatureValid,
		type RunSetup
	} from '$lib/utils/runSetup';
	import { findInvalidVariables, findVariables } from '$lib/utils/variables';

	interface Props {
		projectId: string;
		prompts: Prompt[];
		prompt: Prompt | null;
		testCases: TestCaseSummary[];
		chosen: TestCaseSummary[];
		setup: RunSetup;
		onChange: (part: Partial<RunSetup>) => void;
		onCreatePrompt: () => void;
	}

	let { projectId, prompts, prompt, testCases, chosen, setup, onChange, onCreatePrompt }: Props =
		$props();

	const FIELD = 'flex flex-col gap-1.5';
	const LABEL = 'text-[13px] text-fg-muted';
	const CONTROL = 'h-11 md:h-10';
	const LINK = 'font-medium text-accent-fg hover:underline';

	let models = $derived(getAvailableModels());
	let model = $derived(models.find(({ id }) => id === setup.modelId));
	let providers = $derived([...new Set(models.map(({ provider }) => provider))]);
	let misfit = $derived(prompt && explainMisfit(prompt, testCases));
	let unused = $derived(prompt && describeUnusedVariables(prompt, chosen, setup));
	// Without any variable, the reason above names it already.
	let invalid = $derived(
		prompt && usesTestCase(prompt) ? findInvalidVariables(prompt.userMessage) : []
	);
	let isTemperatureInvalid = $derived(!isSetupTemperatureValid(setup));
</script>

<div class={FIELD}>
	<label for="run-prompt" class={LABEL}>Prompt</label>
	{#if prompts.length === 0}
		<p class="text-fg">This project has no saved prompts.</p>
		<Button variant="secondary" class={CONTROL} onclick={onCreatePrompt}>Create prompt</Button>
	{:else}
		<Select
			id="run-prompt"
			bind:value={() => prompt?.id ?? '', (promptId) => onChange({ promptId })}
			aria-describedby="run-prompt-notes"
			class={CONTROL}
		>
			<option value="" disabled>Choose a prompt</option>
			{#each prompts as option (option.id)}
				<option value={option.id}>{option.name}</option>
			{/each}
		</Select>
		<div id="run-prompt-notes" role="status" class="{FIELD} text-[13px] empty:hidden">
			{#if misfit}
				<p class="wrap-anywhere text-danger-fg">{misfit}</p>
			{/if}
			{#if invalid.length > 0}
				<p class="wrap-anywhere text-warning-fg">
					Not a valid variable, so sent as typed: {invalid.join(', ')}.
				</p>
			{/if}
			{#if unused}
				<p class="wrap-anywhere text-warning-fg">{unused}</p>
			{/if}
			{#if prompt && !prompt.userMessage}
				<p class="text-fg-muted">
					This prompt has no user message, so each test case's own message is used.
				</p>
			{/if}
			{#if prompt && findVariables(prompt.systemPrompt).length > 0}
				<p class="text-warning-fg">
					Variables work only in the user message. The system prompt will be sent as typed.
				</p>
			{/if}
		</div>
	{/if}
</div>

<div class={FIELD}>
	<label for="run-model" class={LABEL}>Model</label>
	{#if getModelsFailed()}
		<p role="alert" class="text-danger-fg">Couldn't load models. Reload the page to try again.</p>
	{:else if !getModelsLoaded()}
		<p role="status" class="text-fg-muted">Loading models...</p>
	{:else if models.length === 0}
		<p class="text-fg">
			No model is available. Add an API key or a local provider.
			<a href={resolve('/projects/[projectId]/settings', { projectId })} class={LINK}>
				Go to Settings
			</a>
		</p>
	{:else}
		<Select
			id="run-model"
			bind:value={() => model?.id ?? '', (modelId) => onChange({ modelId })}
			class={CONTROL}
		>
			<option value="" disabled>Choose a model</option>
			{#each providers as provider (provider)}
				<optgroup label={PROVIDER_DISPLAY_NAMES[provider]}>
					{#each models.filter((item) => item.provider === provider) as option (option.id)}
						<option value={option.id}>{option.name}</option>
					{/each}
				</optgroup>
			{/each}
		</Select>
		{#if model?.provider === 'lmstudio'}
			<p class="text-[13px] text-warning-fg">
				LM Studio may cut text that doesn't fit, without an error.
			</p>
		{/if}
	{/if}
</div>

<div class={FIELD}>
	<label for="run-temperature" class={LABEL}>Temperature</label>
	<Input
		id="run-temperature"
		type="number"
		min="0"
		max="2"
		step="0.1"
		placeholder="Model default"
		bind:value={() => setup.temperature, (value) => onChange({ temperature: value ?? null })}
		oninput={(event) =>
			onChange({ isTemperatureUnreadable: event.currentTarget.validity.badInput })}
		aria-invalid={isTemperatureInvalid}
		aria-describedby="run-temperature-help {isTemperatureInvalid ? 'run-temperature-error' : ''}"
		class={CONTROL}
	/>
	{#if isTemperatureInvalid}
		<p id="run-temperature-error" role="alert" class="text-[13px] text-danger-fg">
			{TEMPERATURE_INVALID}
		</p>
	{/if}
	<p id="run-temperature-help" class="text-[13px] text-fg-muted">
		0 to 2. Lower is more predictable. Higher is more varied. Some models ignore it.
	</p>
</div>
