<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DropdownMenu } from 'bits-ui';

	interface Props {
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		children: Snippet;
	}

	let { trigger, children }: Props = $props();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger child={trigger} />
	<DropdownMenu.Portal>
		<DropdownMenu.Content
			side="top"
			align="start"
			sideOffset={8}
			class="z-50 w-56 rounded-lg border border-line bg-raised py-1 shadow-lg focus:outline-none"
		>
			{@render children()}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
