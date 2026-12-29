<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import Checkbox from '$lib/components/ui/Checkbox.svelte';
	import type { Prompt, TestCaseSummary } from '$lib/types/database';
	import { findMissingNames, MESSAGE_NEEDED, needsMessage, usesTestCase } from '$lib/utils/run';
	import { getAdditions, withAdditions, type RunSetup } from '$lib/utils/runSetup';

	interface Props {
		testCases: TestCaseSummary[];
		prompt: Prompt | null;
		setup: RunSetup;
		chosen: TestCaseSummary[];
		onTick: (ids: string[], isTicked: boolean) => void;
		onPreview: (id: string) => void;
	}

	let { testCases, prompt, setup, chosen, onTick, onPreview }: Props = $props();

	const TAG = 'shrink-0 rounded px-1.5 text-xs';

	let canRun = $derived(prompt !== null && usesTestCase(prompt));
	// The setup can also hold test cases that were deleted.
	let tickedCount = $derived(testCases.filter(({ id }) => setup.ticked.has(id)).length);
	let incompleteCount = $derived(canRun ? tickedCount - chosen.length : 0);
	let total = $derived(`${testCases.length} test ${testCases.length === 1 ? 'case' : 'cases'}`);

	function describeMissing(prompt: Prompt, testCase: TestCaseSummary): string | null {
		if (needsMessage(prompt, testCase)) return MESSAGE_NEEDED;
		const names = findMissingNames(
			prompt,
			withAdditions(testCase, getAdditions(setup, testCase.id))
		);
		if (names.length === 0) return null;
		return `Missing ${names.length === 1 ? 'value' : 'values'}: ${names.join(', ')}`;
	}
</script>

{#if !prompt}
	<p class="px-5 py-6 text-fg-muted">Choose a prompt to see which of the {total} fit it.</p>
{:else}
	<div class="border-b border-line-subtle px-4 py-2 md:px-5">
		<label class="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-fg md:min-h-9">
			<Checkbox
				checked={tickedCount > 0 && tickedCount === testCases.length}
				indeterminate={tickedCount > 0 && tickedCount < testCases.length}
				disabled={!canRun || testCases.length === 0}
				aria-label="Select all test cases"
				onchange={(event) =>
					onTick(
						testCases.map(({ id }) => id),
						event.currentTarget.checked
					)}
			/>
			<span>
				{chosen.length} of {testCases.length} will be sent
				{#if incompleteCount > 0}
					<span class="font-normal text-fg-muted">
						· {incompleteCount} selected but incomplete
					</span>
				{/if}
			</span>
		</label>
	</div>
	<ul class="px-1 pt-1 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-2">
		{#each testCases as testCase (testCase.id)}
			{@const { id, name } = testCase}
			{@const isTicked = setup.ticked.has(id)}
			{@const missing = describeMissing(prompt, testCase)}
			<li class="flex items-center gap-2 rounded-lg pr-3 hover:bg-raised">
				<label
					class="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 pl-3 md:min-h-10 {canRun
						? 'cursor-pointer text-fg'
						: 'cursor-not-allowed text-fg-muted'}"
				>
					<Checkbox
						checked={isTicked}
						disabled={!canRun}
						aria-describedby={missing ? `reason-${id}` : undefined}
						onchange={(event) => onTick([id], event.currentTarget.checked)}
					/>
					<span class="min-w-0 flex-1 wrap-anywhere">
						{name}
						{#if missing}
							<span id="reason-{id}" class="block text-[13px] text-fg-muted">{missing}</span>
						{/if}
					</span>
					{#if isTicked && missing}
						<span class="{TAG} bg-warning-surface text-warning-fg">Not sent</span>
					{:else if setup.changedIds.has(id)}
						<span class="{TAG} bg-warning-surface text-warning-fg">Changed</span>
					{:else if setup.newIds.has(id)}
						<span class="{TAG} bg-accent-surface text-accent-fg">New</span>
					{:else if setup.editedIds.has(id)}
						<span class="{TAG} bg-accent-surface text-accent-fg">Edited since last run</span>
					{:else if setup.unfitBeforeIds.has(id)}
						<span class="{TAG} bg-accent-surface text-accent-fg">Didn't fit last run</span>
					{/if}
				</label>
				<Button
					id="preview-{id}"
					variant="ghost"
					size="sm"
					class="h-11 hover:bg-hover! md:h-8"
					aria-label="Preview {name}"
					onclick={() => onPreview(id)}
				>
					Preview
				</Button>
			</li>
		{/each}
	</ul>
{/if}
