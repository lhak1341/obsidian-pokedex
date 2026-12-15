<script lang="ts">
	import type { PokedexTableRow } from "../../data/types";
	import type { QuickJumpItem } from "../../utils/quickJump";
	import { formatDexNumber, formatPokemonDisplayName } from "../../utils/pokemonDisplay";
	import TypeBadge from "./TypeBadge.svelte";

	let { items, activeIndex, onSelect, onHover, mark }: {
		items: QuickJumpItem[];
		activeIndex: number;
		onSelect: (item: QuickJumpItem) => void;
		onHover: (index: number) => void;
		// A warning after a Pokémon's name, or null: TeamQuickAdd's "not in
		// Gen N". The entry stays choosable.
		mark?: (row: PokedexTableRow) => string | null;
	} = $props();
</script>

<ul class="quick-jump-dropdown-results">
	{#each items as item, i (item.kind === "type" ? `type:${item.type}` : item.row.id)}
		<li>
			<!-- preventDefault keeps focus on the input instead of moving it to
			this button, which would fire the input's onblur (closing this list)
			before the click/select below ever runs. -->
			<button
				type="button"
				class:active={i === activeIndex}
				onmousedown={(e) => { e.preventDefault(); onSelect(item); }}
				onmouseenter={() => onHover(i)}
			>
				{#if item.kind === "type"}
					<!-- Always the text badge, whatever the Type icons setting:
					the word is what the user just typed. -->
					<span class="quick-jump-dropdown-id">Filter</span>
					<TypeBadge type={item.type} />
				{:else}
					<span class="quick-jump-dropdown-id">#{formatDexNumber(item.row.dexNumber)}</span>
					<span class="quick-jump-dropdown-name">{formatPokemonDisplayName(item.row)}</span>
					{@const warning = mark?.(item.row) ?? null}
					{#if warning}
						<span class="lk-chip lk-chip--warning quick-jump-dropdown-mark">{warning}</span>
					{/if}
				{/if}
			</button>
		</li>
	{/each}
</ul>

<style>
	.quick-jump-dropdown-results {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 50;
		margin: 0;
		padding: 4px;
		list-style: none;
		background: var(--lk-surface);
		border: 1px solid var(--lk-border);
		border-radius: var(--lk-radius-m);
		box-shadow: var(--lk-shadow-s);
		max-height: 260px;
		overflow-y: auto;
	}
	.quick-jump-dropdown-results li {
		display: block;
	}
	.quick-jump-dropdown-results button {
		display: flex;
		align-items: baseline;
		/* Obsidian's own button CSS sets justify-content: center — harmless
		to override since we declare it ourselves rather than relying on the
		flex default, same class of issue as the button height/img max-width
		overrides noted elsewhere in this codebase. */
		justify-content: flex-start;
		gap: 8px;
		width: 100%;
		height: auto;
		padding: 6px 8px;
		background: transparent;
		border: none;
		border-radius: var(--lk-radius-s);
		box-shadow: none;
		text-align: left;
		cursor: pointer;
	}
	.quick-jump-dropdown-results button:hover, .quick-jump-dropdown-results button.active {
		background: var(--lk-surface-hover);
	}
	.quick-jump-dropdown-id {
		font-family: var(--lk-font-code);
		font-size: 0.8em;
		color: var(--lk-text-muted);
	}
	.quick-jump-dropdown-name {
		text-transform: capitalize;
	}
	.quick-jump-dropdown-mark {
		margin-left: auto;
		font-size: 0.75em;
	}
</style>
