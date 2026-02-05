<script lang="ts">
	interface Props {
		src?: string;
		alt?: string;
		initials?: string;
		size?: 'sm' | 'md' | 'lg';
	}

	let { src, alt = 'Avatar', initials = '?', size = 'md' }: Props = $props();

	const sizes = {
		sm: 'h-8 w-8 text-xs',
		md: 'h-10 w-10 text-sm',
		lg: 'h-12 w-12 text-base'
	};
</script>

{#if src}
	<img {src} {alt} class="rounded-full object-cover {sizes[size]}" />
{:else}
	<div
		class="flex items-center justify-center rounded-full bg-emerald-600 font-medium text-white {sizes[
			size
		]}"
	>
		{initials}
	</div>
{/if}
