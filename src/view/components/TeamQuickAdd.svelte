<script lang="ts">
	import type { PokedexTableRow } from "../../data/types";
	import { isLaterGeneration } from "../../utils/teamAnalysis";
	import { createQuickJumpDropdown } from "../quickJumpDropdown.svelte";
	import QuickJumpDropdown from "./QuickJumpDropdown.svelte";

	// The Team screen's quick-add box: the quick-jump dropdown's third caller,
	// whose select adds a member at the end of the team. It searches every
	// enabled generation, not the team's: a later-generation Pokémon is marked
	// "not in Gen N" and can still be added (the roster card warns again).
	// Enter or a click adds, clears the box and keeps focus, so several can be
	// added in a row; past six still adds (the team warns "7 of 6").
	let { rows, generation, onAdd }: {
		// Unscoped browse rows: a member is stored by its PokeAPI name.
		rows: PokedexTableRow[];
		// The team's generation, or null when it has none (no marks then).
		generation: number | null;
		onAdd: (row: PokedexTableRow) => void;
	} = $props();

	let query = $state("");
	let inputEl: HTMLInputElement | undefined;

	// An empty place on the roster, or Enter in a new team's name, leads here.
	export function focus(): void {
		inputEl?.focus();
	}

	const quickJump = createQuickJumpDropdown({
		rows: () => rows,
		query: () => query,
		inputRef: () => inputEl,
		// Mod+Shift+L focuses this box on the Team screen.
		screen: "team",
		// No blur, unlike QuickSearch: focus stays for the next name.
		onSelect: (id) => {
			const row = rows.find((r) => r.id === id);
			if (row) onAdd(row);
			query = "";
		},
		onEscape: () => {
			query = "";
		},
	});

	function laterGeneration(row: PokedexTableRow): string | null {
		return isLaterGeneration(row, generation) ? `not in Gen ${generation}` : null;
	}
</script>

<div class="team-quick-add">
	<input
		bind:this={inputEl}
		type="text"
		class="team-quick-add-input"
		placeholder="Add a Pokémon..."
		aria-label="Add a Pokémon to this team"
		bind:value={query}
		onfocus={quickJump.onFocus}
		oninput={quickJump.onInput}
		onblur={quickJump.onBlur}
		onkeydown={quickJump.onKeydown}
	/>
	{#if quickJump.open && quickJump.items.length > 0}
		<QuickJumpDropdown
			items={quickJump.items}
			activeIndex={quickJump.activeIndex}
			onSelect={quickJump.select}
			onHover={(i) => (quickJump.activeIndex = i)}
			mark={laterGeneration}
		/>
	{/if}
</div>

<style>
	.team-quick-add {
		position: relative;
		width: 100%;
	}
	.team-quick-add-input {
		width: 100%;
	}
</style>
