<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DropdownMenu } from 'bits-ui';

	interface Props {
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		side?: 'top' | 'bottom';
		children: Snippet;
	}

	let { trigger, side = 'top', children }: Props = $props();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger child={trigger} />
	<DropdownMenu.Portal>
		<DropdownMenu.Content
			{side}
			align="start"
			sideOffset={8}
			class="z-50 w-(--bits-dropdown-menu-anchor-width) max-w-[calc(100vw-1rem)] min-w-56 rounded-lg border border-line bg-raised py-1 shadow-lg focus:outline-none"
		>
			{@render children()}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
