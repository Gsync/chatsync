<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import type { Snippet } from 'svelte';
	import { Command, Popover } from 'bits-ui';

	interface Option {
		value: string;
		label: string;
		disabled?: boolean;
	}

	interface Props {
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		groups: { label: string; options: Option[] }[];
		value: string;
		onSelect: (value: string) => void;
		placeholder: string;
		emptyText: string;
		notes?: string[];
		matchWidth?: boolean;
		// Stays in view below the list, whatever the search.
		pinned?: Option;
	}

	let {
		trigger,
		groups,
		value,
		onSelect,
		placeholder,
		emptyText,
		notes = [],
		matchWidth = false,
		pinned
	}: Props = $props();

	let open = $state(false);

	function matchLabel(_value: string, search: string, keywords: string[] = []) {
		return keywords[0]?.toLowerCase().includes(search.toLowerCase()) ? 1 : 0;
	}

	function select(next: string) {
		open = false;
		onSelect(next);
	}
</script>

<Popover.Root bind:open>
	<Popover.Trigger child={trigger} />
	<Popover.Portal>
		<Popover.Content
			align="start"
			sideOffset={4}
			collisionPadding={8}
			aria-label={placeholder}
			class="z-50 overflow-hidden rounded-lg border border-line bg-raised shadow-lg focus:outline-none {matchWidth
				? 'w-(--bits-popover-anchor-width)'
				: 'w-64'}"
		>
			<Command.Root {value} filter={matchLabel} vimBindings={false} label={placeholder}>
				<div class="border-b border-line p-2">
					<Command.Input
						{placeholder}
						class="w-full rounded border border-line bg-surface px-2 py-1 text-sm text-fg placeholder-fg-subtle focus:border-accent-fg focus:outline-none"
					/>
				</div>
				{#each notes as note (note)}
					<p class="px-3 pt-2 text-xs text-fg-muted">{note}</p>
				{/each}
				<Command.List>
					<div class="max-h-64 overflow-y-auto pb-1">
						<Command.Empty class="px-3 py-4 text-center text-sm text-fg-subtle">
							{emptyText}
						</Command.Empty>
						{#each groups as group (group.label)}
							<Command.Group value={group.label}>
								{#if group.label}
									<Command.GroupHeading
										class="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase"
									>
										{group.label}
									</Command.GroupHeading>
								{/if}
								<Command.GroupItems>
									{#each group.options as option (option.value)}
										<Command.Item
											value={option.value}
											keywords={[option.label]}
											disabled={option.disabled}
											onSelect={() => select(option.value)}
											aria-current={option.value === value}
											class="cursor-pointer truncate px-3 py-1.5 text-sm text-fg-muted aria-[current=true]:text-accent-fg data-disabled:cursor-not-allowed data-disabled:opacity-40 data-selected:bg-hover data-selected:text-fg"
										>
											{option.label}
										</Command.Item>
									{/each}
								</Command.GroupItems>
							</Command.Group>
						{/each}
					</div>
					{#if pinned}
						<div class="border-t border-line py-1">
							<Command.Item
								value={pinned.value}
								keywords={[pinned.label]}
								forceMount
								onSelect={() => select(pinned.value)}
								aria-current={pinned.value === value}
								class="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-fg-muted aria-[current=true]:text-accent-fg data-selected:bg-hover data-selected:text-fg"
							>
								<Plus class="h-4 w-4 shrink-0" />
								{pinned.label}
							</Command.Item>
						</div>
					{/if}
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
