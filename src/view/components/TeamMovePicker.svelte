<script lang="ts">
	import { findMove } from "../../data/moveNames";
	import type { MoveDetail, MoveEntry } from "../../data/types";
	import { balanceMoveColumns, movePickerColumnCount, type PreEvolutionLearnset, resolveMovePicker } from "../../utils/movePicker";
	import { formatItemName } from "../../utils/pokemonDisplay";
	import { getScroller, watchSize } from "../viewportWatch";
	import MoveTable from "./MoveTable.svelte";
	import MoveTabs from "./MoveTabs.svelte";

	// A Team member's move picker (CONTEXT.md "Team member"): the detail
	// screen's move table for the team's game, with its learn-method tabs, a
	// search across every tab and a type filter. Only moves the member or a
	// pre-evolution learns in that game are offered (utils/movePicker.ts). A
	// tap on a row picks; the Team screen writes it and decides when the picker
	// closes. Wide, every tab is a column of its own; at phone width the Team
	// screen shows it alone, as a full-screen sheet, with the tabs.
	let {
		memberLabel, gameLabel, game, generation, learnset, preEvolutions, moveDetails, taken, replacing, useTypeIcons, useCategoryIcons, sheet, onPick, onClose,
	}: {
		// The member's display name, and the team's game's label (X/Y).
		memberLabel: string;
		gameLabel: string;
		game: string;
		generation: number;
		// undefined while it loads, null when it couldn't load.
		learnset: readonly MoveEntry[] | null | undefined;
		// Its pre-evolutions' learnsets that have loaded, first stage first:
		// the "As Staryu" sections.
		preEvolutions: readonly PreEvolutionLearnset[];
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

	// Sections are named by their headings (aria-labelledby): Obsidian draws
	// the nearest aria-label as a hover tooltip, over every row's Info popover.
	const uid = $props.id();

	// View state, not saved: a picker opens on Level-Up with no search.
	let method = $state("level-up");
	let query = $state("");
	let type = $state<string | null>(null);

	const resolve = (columns: boolean) =>
		learnset ? resolveMovePicker(learnset, game, generation, { method, query, type, columns }, moveDetails, taken, preEvolutions) : null;
	const tabbed = $derived(resolve(false));

	// Wide, each section (a learn method, a pre-evolution) is a table of its
	// own, side by side: two halves of one list read as one table of half the
	// moves. Its own width, not the leaf's, since the Team list sits beside it.
	// COLUMN_GAP is .picker-columns' gap (--lk-space-5).
	const COLUMN_GAP = 20;
	let pickerEl = $state<HTMLElement>();
	let width = $state(0);
	$effect(() => {
		const el = pickerEl;
		if (!el) return;
		// Read once at mount: left 0 until the observer's first callback, the
		// picker drew one column, that callback turned on .wide, and the section
		// it observes grew in the same frame, which the browser logs as
		// "ResizeObserver loop completed with undelivered notifications" (one per
		// opening) and the picker laid itself out twice.
		width = el.clientWidth;
		return watchSize(el, () => el.clientWidth, (w) => (width = w));
	});
	const columnCount = $derived(sheet || !tabbed ? 1 : movePickerColumnCount(width, COLUMN_GAP, tabbed.methodTabs.length));
	const wide = $derived(columnCount >= 2);
	const view = $derived(wide ? resolve(true) : tabbed);
	// A search keeps the column count, so the columns don't jump as it narrows.
	const columns = $derived(
		view === null || !wide ? [] : balanceMoveColumns(view.groups.map((g) => g.rows.length), columnCount).map((c) => c.map((i) => view.groups[i])),
	);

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

<section class="move-picker" class:sheet class:wide bind:this={pickerEl} aria-labelledby={`${uid}-title`}>
	<div class="picker-bar">
	<header class="picker-header">
		<div class="picker-title">
			<h3 id={`${uid}-title`}>{replacing ? `Replace ${findMove(replacing)?.label ?? slugText(replacing)}` : "Add a move"}</h3>
			<span class="picker-subtitle">{memberLabel} · {gameLabel}</span>
		</div>
		<button type="button" class="lk-button" onclick={onClose}>Done</button>
	</header>
	<div class="picker-controls">
		<input type="search" class="picker-search" placeholder={wide ? "Search moves..." : "Search every tab..."} aria-label="Search moves" bind:value={query} />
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
		{#if !view.searching && !wide}
			<MoveTabs tabs={view.methodTabs} active={view.method} onSelect={(key) => (method = key)} />
		{/if}
		{#if view.rows.length === 0}
			<p class="text-muted">No moves match.</p>
		{:else if wide}
			<div class="picker-columns" style:--pkdx-move-columns={columnCount}>
				{#each columns as column, i (i)}
					<div class="picker-column">
						{#each column as group (group.key)}
							<section class="move-group" aria-labelledby={`${uid}-${group.key}`}>
								<h4 class="move-group-head" id={`${uid}-${group.key}`}>
									{group.label}<span class="move-group-count">{group.rows.length}</span>
									{#if group.note}<span class="move-group-note">{group.note}</span>{/if}
								</h4>
								<MoveTable
									rows={group.rows}
									showLevel={group.showLevel}
									showCategory={view.showCategory}
									columnCount={group.columnCount}
									{useTypeIcons}
									{useCategoryIcons}
									{describe}
									onPick={(move) => onPick(move.name)}
								/>
							</section>
						{/each}
					</div>
				{/each}
			</div>
		{:else}
			<MoveTable
				rows={view.rows}
				showLevel={view.showLevel}
				showCategory={view.showCategory}
				columnCount={view.columnCount}
				{useTypeIcons}
				{useCategoryIcons}
				{describe}
				onPick={(move) => onPick(move.name)}
			/>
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
	/* One column per share of the width (movePickerColumnCount), each a
	section's own table: a search that empties one leaves its place, so the
	others don't widen under the pointer. */
	.picker-columns {
		display: grid;
		grid-template-columns: repeat(var(--pkdx-move-columns), minmax(0, 1fr));
		align-items: start;
		gap: var(--lk-space-5);
	}
	.picker-column {
		display: flex;
		flex-direction: column;
		gap: var(--lk-space-4);
		min-width: 0;
	}
	/* A section's name and count over its table, ruled off so each column
	reads as its own list. */
	.move-group-head {
		display: flex;
		align-items: baseline;
		gap: var(--lk-space-2);
		margin: 0 0 var(--lk-space-1);
		padding-bottom: 4px;
		border-bottom: 1px solid var(--lk-border-strong);
		font-size: 0.95em;
		font-weight: 600;
	}
	.move-group-count,
	.move-group-note {
		color: var(--lk-text-muted);
		font-weight: 400;
		font-size: 0.85em;
	}
	.move-group-note {
		margin-left: auto;
	}
	.picker-list {
		min-height: var(--pkdx-moves-room, 0);
	}
	.untyped {
		margin: var(--lk-space-2) 0 0;
		font-size: 0.85em;
	}
</style>
