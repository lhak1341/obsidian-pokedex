<script lang="ts">
	import type { MoveTab } from "../../utils/moveRows";

	// A row of move tabs (a game's, or its learn methods'), shared by
	// MoveBrowser and TeamMovePicker. `compact` is the content-width form the
	// game switcher takes in the Moves heading.
	let { tabs, active, onSelect, compact = false }: {
		tabs: readonly MoveTab[];
		active: string | null;
		onSelect: (key: string) => void;
		compact?: boolean;
	} = $props();
</script>

<div class="move-tabs" class:compact>
	{#each tabs as tab (tab.key)}
		<button type="button" class="move-tab" class:active={active === tab.key} onclick={() => onSelect(tab.key)}>
			{tab.label}
		</button>
	{/each}
</div>

<style>
	/* Segmented-pill control, matching obsidian-calendar-notes'
	GranularitySection tab bar (Daily/Weekly/.../Yearly) rather than the
	outlined-chip look FilterBar uses elsewhere in this plugin — moves' tab
	rows read as one linked control, closer to a granularity switch than
	a set of independent filter chips. */
	.move-tabs {
		display: flex;
		gap: 4px;
		padding: 4px;
		margin-bottom: 10px;
		background: var(--lk-surface-sunken);
		border: 1px solid var(--lk-border);
		border-radius: 10px;
	}
	/* Compact, content-width variant for the FRLG/RSE game toggle — sits in
	the section heading's corner rather than stretching like the method
	tabs below it. */
	.move-tabs.compact {
		display: inline-flex;
		margin-bottom: 0;
	}
	.move-tabs.compact .move-tab {
		flex: none;
		padding: 4px 10px;
	}
	.move-tab {
		flex: 1;
		background: transparent;
		border: none;
		border-radius: 7px;
		height: auto;
		padding: 6px 4px;
		cursor: pointer;
		font-size: 0.85em;
		font-weight: 500;
		color: var(--lk-text);
		transition: background var(--lk-duration-fast) ease-out, color var(--lk-duration-fast) ease-out;
	}
	.move-tab:hover:not(.active) {
		background: var(--lk-surface-hover);
	}
	.move-tab.active {
		background: var(--lk-surface);
		box-shadow: var(--lk-shadow-s);
	}
	/* MoveTable's narrow form (its `moves` container, declared by the
	component around these tabs: MoveBrowser, TeamMovePicker). */
	@container moves (width < 400px) {
		.move-tabs.compact .move-tab {
			padding: 4px 6px;
		}
	}
</style>
