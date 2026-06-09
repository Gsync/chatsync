<script lang="ts">
	interface Dataset {
		label: string;
		scores: number[];
		color: string;
	}

	interface Props {
		criteria: string[];
		datasets: Dataset[];
	}

	let { criteria, datasets }: Props = $props();
</script>

<div class="space-y-3" role="list" aria-label="Criteria scores by model">
	{#each criteria as criterion, i}
		<div role="listitem">
			<div class="mb-1 text-xs text-zinc-400">{criterion}</div>
			<div class="flex gap-1.5">
				{#each datasets as ds}
					{@const score = ds.scores[i] ?? 0}
					<div class="flex flex-1 flex-col items-center gap-0.5">
						<div class="relative h-16 w-full overflow-hidden rounded-sm bg-zinc-800">
							<div
								class="absolute bottom-0 left-0 right-0 transition-all duration-300"
								style:height="{(score / 5) * 100}%"
								style:background-color={ds.color}
								aria-label="{ds.label}: {score}/5"
								role="meter"
								aria-valuenow={score}
								aria-valuemin={0}
								aria-valuemax={5}
							></div>
						</div>
						<span class="tabular-nums text-xs text-zinc-400">{score}</span>
					</div>
				{/each}
			</div>
		</div>
	{/each}
</div>

<!-- Screen-reader table -->
<table class="sr-only">
	<caption>Criteria scores</caption>
	<thead>
		<tr>
			<th>Criterion</th>
			{#each datasets as ds}<th>{ds.label}</th>{/each}
		</tr>
	</thead>
	<tbody>
		{#each criteria as criterion, i}
			<tr>
				<td>{criterion}</td>
				{#each datasets as ds}<td>{ds.scores[i] ?? 0}/5</td>{/each}
			</tr>
		{/each}
	</tbody>
</table>
