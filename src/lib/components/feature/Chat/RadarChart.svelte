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

	const SIZE = 240;
	const CENTER = SIZE / 2;
	const RADIUS = 90;
	const LEVELS = 5;

	function toXY(angle: number, r: number): { x: number; y: number } {
		return {
			x: CENTER + r * Math.cos(angle - Math.PI / 2),
			y: CENTER + r * Math.sin(angle - Math.PI / 2)
		};
	}

	let angles = $derived(criteria.map((_, i) => (2 * Math.PI * i) / criteria.length));

	function polygonPoints(scores: number[]): string {
		return scores
			.map((s, i) => {
				const r = (s / 5) * RADIUS;
				const p = toXY(angles[i], r);
				return `${p.x},${p.y}`;
			})
			.join(' ');
	}

	let gridLevels = $derived(
		Array.from({ length: LEVELS }, (_, i) => {
			const r = RADIUS * ((i + 1) / LEVELS);
			return criteria.map((_, j) => toXY(angles[j], r));
		})
	);

	function gridPath(points: { x: number; y: number }[]): string {
		return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + 'Z';
	}

	// Accessibility text summary
	let summary = $derived(() => {
		if (!datasets.length) return '';
		const winner = datasets.reduce((a, b) => {
			const aAvg = a.scores.reduce((s, v) => s + v, 0) / a.scores.length;
			const bAvg = b.scores.reduce((s, v) => s + v, 0) / b.scores.length;
			return aAvg >= bAvg ? a : b;
		});
		return `Radar chart comparing ${datasets.map((d) => d.label).join(', ')}. ${winner.label} leads overall.`;
	});
</script>

<div class="relative">
	<svg
		width={SIZE}
		height={SIZE}
		viewBox="0 0 {SIZE} {SIZE}"
		aria-label={summary()}
		role="img"
		class="mx-auto block"
	>
		<!-- Grid -->
		{#each gridLevels as level}
			<path d={gridPath(level)} fill="none" stroke="#3f3f46" stroke-width="0.5" />
		{/each}

		<!-- Axes -->
		{#each angles as angle, i}
			{@const end = toXY(angle, RADIUS)}
			<line x1={CENTER} y1={CENTER} x2={end.x} y2={end.y} stroke="#52525b" stroke-width="0.5" />
		{/each}

		<!-- Datasets -->
		{#each datasets as ds}
			<polygon
				points={polygonPoints(ds.scores)}
				fill={ds.color}
				fill-opacity="0.2"
				stroke={ds.color}
				stroke-width="1.5"
				stroke-linejoin="round"
			/>
		{/each}

		<!-- Axis labels -->
		{#each criteria as label, i}
			{@const pos = toXY(angles[i], RADIUS + 14)}
			<text
				x={pos.x}
				y={pos.y}
				text-anchor="middle"
				dominant-baseline="middle"
				font-size="8"
				fill="#a1a1aa"
			>
				{label}
			</text>
		{/each}
	</svg>

	<!-- Legend -->
	<div class="mt-2 flex flex-wrap justify-center gap-3">
		{#each datasets as ds}
			<div class="flex items-center gap-1">
				<span class="h-2 w-4 rounded-sm" style:background-color={ds.color}></span>
				<span class="text-xs text-zinc-400">{ds.label}</span>
			</div>
		{/each}
	</div>
</div>
