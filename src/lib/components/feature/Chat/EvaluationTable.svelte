<script lang="ts">
	import Markdown from 'svelte-exmarkdown';
	import type { EvaluationView } from '$lib/utils/evaluationView';

	let { view }: { view: EvaluationView } = $props();

	const ROW_CLASS =
		'grid gap-x-6 gap-y-3 py-4 md:grid-cols-[7rem_repeat(var(--columns),minmax(0,1fr))]';

	function scoreColor(score: number): string {
		if (score >= 4) return 'text-emerald-400';
		if (score >= 3) return 'text-amber-400';
		return 'text-red-400';
	}
</script>

<div class="divide-y divide-zinc-800" style:--columns={view.columns.length}>
	<div class={ROW_CLASS}>
		<div class="hidden md:block"></div>
		{#each view.columns as column (column.id)}
			<div class="min-w-0">
				<div class="flex items-center gap-2">
					{#if column.rank !== null}
						<span class="text-xs text-zinc-400 tabular-nums">#{column.rank}</span>
					{/if}
					<h3 class="min-w-0 truncate text-sm font-semibold text-zinc-100" title={column.name}>
						{column.name}
					</h3>
					{#if column.isSelfEvaluated}
						<span
							class="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300"
							title="This model judged its own response, so its score may be biased"
						>
							Self-judged
						</span>
					{/if}
					<span class="ml-auto text-sm font-semibold tabular-nums {scoreColor(column.overall)}">
						{column.overall}/5
					</span>
				</div>
				{#if column.summary}
					<div class="mt-1 text-sm text-zinc-300"><Markdown md={column.summary} /></div>
				{/if}
			</div>
		{/each}
	</div>

	{#each view.criteria as criterion (criterion)}
		<section class={ROW_CLASS}>
			<h4 class="text-sm font-medium text-zinc-200">{criterion}</h4>
			{#each view.columns as column (column.id)}
				{@const entry = column.criteria.find((c) => c.criterion === criterion)}
				<div class="min-w-0">
					<div class="mb-0.5 truncate text-xs text-zinc-400 md:sr-only">{column.name}</div>
					{#if entry}
						<div class="flex items-center gap-2 {scoreColor(entry.score)}">
							<div class="flex w-28 gap-1" aria-hidden="true">
								{#each [1, 2, 3, 4, 5] as step (step)}
									<span
										class="h-1.5 flex-1 rounded-full {step <= entry.score
											? 'bg-current'
											: 'bg-zinc-800'}"
									></span>
								{/each}
							</div>
							<span class="text-sm font-medium tabular-nums">
								{entry.score}<span class="sr-only"> out of 5</span>
							</span>
						</div>
						{#if entry.justification}
							<div class="mt-1 text-sm text-zinc-400"><Markdown md={entry.justification} /></div>
						{/if}
					{:else}
						<span class="text-sm text-zinc-500">Not scored</span>
					{/if}
				</div>
			{/each}
		</section>
	{/each}
</div>
