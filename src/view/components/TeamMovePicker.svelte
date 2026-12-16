<script lang="ts">
	import { findMove } from "../../data/moveNames";
	import type { MoveDetail, MoveEntry } from "../../data/types";
	import { resolveMovePicker, splitMovePickerRows } from "../../utils/movePicker";
	import { formatItemName } from "../../utils/pokemonDisplay";
	import { getScroller, watchSize } from "../viewportWatch";
	import MoveTable from "./MoveTable.svelte";
	import MoveTabs from "./MoveTabs.svelte";

	// A Team member's move picker (CONTEXT.md "Team member"): the detail
	// screen's move table for the team's game, with its learn-method tabs, a
	// search across every tab and a type filter. Only moves the species learns
	// in that game are offered (utils/movePicker.ts). A tap on a row picks; the
	// Team screen writes it and decides when the picker closes. At phone width
	// the Team screen shows it alone, as a full-screen sheet.
	let {
		memberLabel, gameLabel, game, generation, learnset, moveDetails, taken, replacing, useTypeIcons, useCategoryIcons, sheet, onPick, onClose,
	}: {
		// The member's display name, and the team's game's label (X/Y).
		memberLabel: string;
		gameLabel: string;
		game: string;
		generation: number;
		// undefined while it loads, null when it couldn't load.
		learnset: readonly MoveEntry[] | null | undefined;
		// Each move's details by name: null when its load failed, missing while
		// it loads (its row shows "…" and a type filter leaves it out).
		moveDetails: ReadonlyMap<string, MoveDetail | null>;
		// The member's moves: shown, faded, and not pickable again.
		taken: readonly string[];
		// The move being replaced, or null when adding to an empty slot.
		replacing: string | null;
		useTypeIcons: boolean;
		useCategoryIcons: boolean;
		// Drawn as the whole screen (the phone band): its header sticks.
		sheet: boolean;
		onPick: (move: string) => void;
		onClose: () => void;
	} = $props();

	// View state, not saved: a picker opens on Level-Up with no search.
	let method = $state("level-up");
	let query = $state("");
	let type = $state<string | null>(null);

	const view = $derived(
		learnset ? resolveMovePicker(learnset, game, generation, { method, query, type }, moveDetails, taken) : null,
	);

	// Two tables side by side from here: each half then holds MoveTable's narrow
	// form. Its own width, not the leaf's, since the Team list sits beside it.
	const TWO_TABLES_MIN_WIDTH = 620;
	let pickerEl = $state<HTMLElement>();
	let width = $state(0);
	$effect(() => {
		const el = pickerEl;
		if (!el) return;
		return watchSize(el, () => el.clientWidth, (w) => (width = w));
	});
	const wide = $derived(!sheet && width >= TWO_TABLES_MIN_WIDTH);
	const tables = $derived(view === null ? [] : wide ? splitMovePickerRows(view.rows) : [view.rows]);

	const describe = (name: string) => moveDetails.get(name)?.description;

	// A PokeAPI slug as text no CSS capitalizes (an option, a heading).
	const slugText = formatItemName;

	// As a sheet, the list under the tabs and filters keeps a scroller
	// viewport of room, as MoveBrowser's `.move-list` does: a tab, search or
	// type switch to a short list would otherwise shrink the page under the
	// scroll position and pull the controls from under the finger
	// (src/view/CLAUDE.md). A hidden screen reads 0, so the last real height
	// is kept (watchSize).
	const scrollerOf = getScroller();
	let viewportHeight = $state(0);
	$effect(() => {
		const scroller = scrollerOf();
		if (!scroller || !sheet) return;
		return watchSize(scroller, () => scroller.clientHeight, (h) => (viewportHeight = h));
	});
</script>

<section class="move-picker" class:sheet class:wide bind:this={pickerEl} aria-label="Move picker">
	<div class="picker-bar">
	<header class="picker-header">
		<div class="picker-title">
			<h3>{replacing ? `Replace ${findMove(replacing)?.label ?? slugText(replacing)}` : "Add a move"}</h3>
			<span class="picker-subtitle">{memberLabel} · {gameLabel}</span>
		</div>
		<button type="button" class="lk-button" onclick={onClose}>Done</button>
	</header>
	<div class="picker-controls">
		<input type="search" class="picker-search" placeholder="Search every tab..." aria-label="Search moves" bind:value={query} />
		<select
			class="dropdown"
			aria-label="Type"
			value={type ?? ""}
			onchange={(e) => (type = e.currentTarget.value === "" ? null : e.currentTarget.value)}
		>
			<option value="">All types</option>
			{#each view?.typeOptions ?? [] as option (option)}
				<option value={option}>{slugText(option)}</option>
			{/each}
		</select>
	</div>
	</div>
	{#if learnset === undefined}
		<p class="text-muted">Loading moves...</p>
	{:else if view === null}
		<p class="text-muted">Couldn't load {memberLabel}'s moves. Close and open the picker to try again.</p>
	{:else if view.methodTabs.length === 0}
		<p class="text-muted">{memberLabel} learns no moves in {gameLabel}.</p>
	{:else}
		<div class="picker-list" style:--pkdx-moves-room={sheet && viewportHeight > 0 ? `${viewportHeight}px` : undefined}>
		{#if !view.searching}
			<MoveTabs tabs={view.methodTabs} active={view.method} onSelect={(key) => (method = key)} />
		{/if}
		{#if view.rows.length === 0}
			<p class="text-muted">No moves match.</p>
		{:else}
			<div class="picker-tables">
				{#each tables as rows, i (i)}
					<MoveTable
						{rows}
						showLevel={view.showLevel}
						showCategory={view.showCategory}
						columnCount={view.columnCount}
						{useTypeIcons}
						{useCategoryIcons}
						{describe}
						onPick={(move) => onPick(move.name)}
					/>
				{/each}
			</div>
		{/if}
		{#if view.untyped > 0}
			<p class="text-muted untyped">
				{view.untyped === 1 ? "1 move isn't" : `${view.untyped} moves aren't`} shown: {view.untyped === 1 ? "its" : "their"} type hasn't loaded.
			</p>
		{/if}
		</div>
	{/if}
</section>

<style>
	/* The `moves` container MoveTable's and MoveTabs' narrow forms query. */
	.move-picker {
		container: moves / inline-size;
		width: 100%;
		padding: var(--lk-space-3);
		border: 1px solid var(--lk-border-strong);
		border-radius: var(--lk-radius-m);
	}
	/* The whole screen: no card around it, and its header (with Done) stays
	in reach while the list scrolls. It sticks at the scroller's padding edge
	and fills the band above it, as the detail screen's tab bar does
	(src/view/CLAUDE.md). */
	.move-picker.sheet {
		padding: 0;
		border: none;
	}
	.picker-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--lk-space-2);
		margin-bottom: var(--lk-space-2);
	}
	.move-picker.sheet .picker-header {
		position: sticky;
		top: calc(-1 * var(--lk-space-4));
		z-index: 5;
		margin-top: calc(-1 * var(--lk-space-4));
		padding: calc(var(--lk-space-4) + 6px) 0 6px;
		background: var(--lk-surface);
	}
	.picker-title {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	h3 {
		margin: 0;
		font-size: 1.1em;
	}
	/* The member's name as PokeAPI has it: the table capitalizes the same way. */
	.picker-subtitle {
		color: var(--lk-text-muted);
		font-size: 0.85em;
		text-transform: capitalize;
	}
	.picker-controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--lk-space-2);
		margin-bottom: var(--lk-space-2);
	}
	.picker-search {
		flex: 1 1 180px;
		min-width: 0;
	}
	/* The sheet's sticky header needs the picker, not this, to stick within. */
	.move-picker.sheet .picker-bar {
		display: contents;
	}
	/* Wide: title, search, type and Done on one row. */
	.move-picker.wide .picker-bar {
		display: flex;
		align-items: center;
		gap: var(--lk-space-3);
		margin-bottom: var(--lk-space-2);
	}
	.move-picker.wide .picker-header {
		display: contents;
	}
	.move-picker.wide .picker-controls {
		flex: 1;
		margin-bottom: 0;
	}
	.move-picker.wide .picker-header > .lk-button {
		order: 1;
	}
	.move-picker.wide .picker-tables {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-items: start;
		gap: var(--lk-space-5);
	}
	.picker-list {
		min-height: var(--pkdx-moves-room, 0);
	}
	.untyped {
		margin: var(--lk-space-2) 0 0;
		font-size: 0.85em;
	}
</style>
