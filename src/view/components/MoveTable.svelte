<script lang="ts">
	import { moveName } from "../../data/moveNames";
	import type { MoveEntry } from "../../data/types";
	import type { MovePickerRow } from "../../utils/movePicker";
	import type { MoveRow } from "../../utils/moveRows";
	import { createInfoPopover } from "../infoPopover.svelte";
	import { formatItemName } from "../../utils/pokemonDisplay";
	import CategoryBadge from "./CategoryBadge.svelte";
	import InfoPopoverBox from "./InfoPopoverBox.svelte";
	import TypeBadge from "./TypeBadge.svelte";

	// The move table, shared by the detail screen's Moves section
	// (MoveBrowser, resolveMoveView's rows) and a Team member's move picker
	// (TeamMovePicker, resolveMovePicker's rows). With `onPick`, a tap on a row
	// picks its move.
	let { rows, showLevel, showCategory, columnCount, useTypeIcons, useCategoryIcons, describe, onPick }: {
		rows: readonly (MoveRow | MovePickerRow)[];
		showLevel: boolean;
		showCategory: boolean;
		columnCount: number;
		useTypeIcons: boolean;
		useCategoryIcons: boolean;
		// A move's Info popover text: its cached description, null when it has
		// none, undefined while its details load (both read "No description
		// available.").
		describe: (name: string) => string | null | undefined;
		onPick?: (move: MoveEntry) => void;
	} = $props();

	// No fetch on hover: the caller asks for every row's details up front.
	const popover = createInfoPopover();

	// A picker's row is picked by a tap anywhere on it, its name included:
	// the name keeps only the mouse's hover preview, since a tap on an Info
	// target pins the popover and stops the tap (infoPopoverPin.ts).
	function nameTarget(name: string) {
		const target = popover.target(name);
		return onPick ? { onpointerenter: target.onpointerenter, onpointerleave: target.onpointerleave } : target;
	}

	// A move's English name ("Water Gun", "King's Shield"), never its slug:
	// capitalized, "water-gun" read "Water-Gun" (src/view/CLAUDE.md).
	const moveText = (name: string) => moveName(name)?.label ?? formatItemName(name);

	function rowKey(row: MoveRow | MovePickerRow): string {
		if (row.kind === "method") return `method-${row.key}`;
		if (row.kind === "divider") return `divider-${row.level}`;
		return `${row.move.learnMethod}:${row.move.name}:${row.move.levelLearnedAt}`;
	}
</script>

<div class="move-table-box">
	<!-- A column's header at each width (see the moves container
	queries); the th's title spells it out. -->
	{#snippet columnLabel(wide: string, narrow: string, narrowest: string)}
		<span class="label-wide">{wide}</span><span class="label-narrow" aria-hidden="true">{narrow}</span><span
			class="label-narrowest"
			aria-hidden="true">{narrowest}</span
		>
	{/snippet}
	<table class="move-table" class:with-category={showCategory} class:picking={onPick !== undefined}>
		<thead>
			<tr>
				<th>Move</th>
				{#if showLevel}<th class="col-right" title="Level"
						>{@render columnLabel("Level", "Lv", "L")}</th
					>{/if}
				<th class="col-center" title="Type">{@render columnLabel("Type", "Type", "T")}</th>
				{#if showCategory}<th class="col-center" title="Category">{@render columnLabel("Cat", "Cat", "C")}</th>{/if}
				<th class="col-right" title="Power">{@render columnLabel("Pow", "Pow", "P")}</th>
				<th class="col-right col-acc" title="Accuracy">{@render columnLabel("Acc", "Acc", "A")}</th>
				<th class="col-right">PP</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row (rowKey(row))}
				{#if row.kind === "method"}
					<tr class="method-row">
						<th colspan={columnCount} scope="colgroup">{row.label}</th>
					</tr>
				{:else if row.kind === "divider"}
					<tr class="evolve-divider-row">
						<td colspan={columnCount}>
							<svg class="evolve-divider-line" width="100%" height="6">
								<line x1="0" y1="3" x2="100%" y2="3" />
							</svg>
						</td>
					</tr>
				{:else}
					{@const move = row.move}
					{@const shown = row.shown}
					{@const taken = "taken" in row && row.taken}
					<tr
						class:row-shaded={row.moveIndex % 2 === 0}
						class:taken
						aria-disabled={onPick && taken ? "true" : undefined}
						onclick={() => {
							if (onPick && !taken) onPick(move);
						}}
					>
						<td class="move-name-cell"><span class="pkdx-info-target" {...nameTarget(move.name)}>{moveText(move.name)}</span></td>
						{#if showLevel}<td class="col-right num">{move.learnMethod === "level-up" ? move.levelLearnedAt : ""}</td>{/if}
						<td class="col-center">
							{#if shown}
								<!-- Narrow, the name gives way to the type's icon (the
								Type icons setting's look, with the name as its
								tooltip): "Electric" alone took a quarter of the
								table. -->
								<span class="badge-wide"><TypeBadge type={shown.type} useIcon={useTypeIcons} /></span
								><span class="badge-narrow"><TypeBadge type={shown.type} useIcon small /></span>
							{:else}
								…
							{/if}
						</td>
						{#if showCategory}
							<td class="col-center">
								{#if shown}
									<span class="badge-wide"><CategoryBadge category={shown.category} useIcon={useCategoryIcons} /></span
									><span class="badge-narrow"><CategoryBadge category={shown.category} useIcon small /></span>
								{:else}
									…
								{/if}
							</td>
						{/if}
						<td class="col-right num">{shown ? (shown.power ?? "-") : "…"}</td>
						<td class="col-right num col-acc">{shown ? (shown.accuracy ?? "-") : "…"}</td>
						<td class="col-right num">{shown ? shown.pp : "…"}</td>
					</tr>
				{/if}
			{/each}
		</tbody>
	</table>
</div>

<InfoPopoverBox popover={popover}>
	{#if popover.open}
		{describe(popover.open) ?? "No description available."}
	{/if}
</InfoPopoverBox>

<style>
	.move-table {
		width: 100%;
		border-collapse: collapse;
	}
	.move-table th, .move-table td {
		text-align: left;
		padding: 2px 8px;
		text-transform: capitalize;
	}
	/* Numbers as Base Stats draws them (StatBars' .bar-value). */
	.move-table td.num {
		font-family: var(--lk-font-code);
		font-size: 0.85em;
	}
	/* Its own width decides the narrow forms below: the detail screen's
	Moves section, or a Team member's move picker. */
	.move-table-box {
		container: moves / inline-size;
	}
	.label-narrow,
	.label-narrowest,
	.badge-narrow {
		display: none;
	}
	/* With Category, text pills in both badge columns need up to 490px, and a
	1440px window's third column leaves the section 402px: closer cells and
	slimmer pills keep PP on screen without giving up the text. Without
	Category the table fits as it is. */
	@container moves (400px <= width < 500px) {
		.move-table.with-category {
			--pkdx-badge-pad-x: 6px;
			--pkdx-badge-gap: 0;
		}
		.move-table.with-category th,
		.move-table.with-category td:not([colspan]) {
			padding: 2px 4px;
		}
	}
	/* Narrow: a 390px phone pane leaves the section 293px and a 1100px leaf's
	third column 337px, where the full table (368px) ran past the panel and
	hid Pow, Acc and PP. */
	@container moves (width < 400px) {
		.move-table th,
		.move-table td {
			padding: 2px 4px;
		}
		.move-table th {
			font-size: 0.85em;
		}
		.label-wide,
		.badge-wide {
			display: none;
		}
		.label-narrow,
		.badge-narrow {
			display: inline;
		}
	}
	/* Narrowest: a 320px phone pane leaves 223px; the old 600px rail's 239px
	Moves tab still ran 8px over.
	Headers drop to a letter (L, T, P, A; PP stays), so the numbers set the
	column widths. */
	@container moves (width < 280px) {
		.move-table th,
		.move-table td {
			padding: 2px;
		}
		.label-narrow {
			display: none;
		}
		.label-narrowest {
			display: inline;
		}
		/* With 2px between columns, "40 100 30" read as one number: a tint
		on the middle number column sets Pow, Acc and PP apart. It is
		translucent, so the row stripes still show through it. */
		.move-table .col-acc {
			background-color: color-mix(in srgb, var(--lk-text) 7%, transparent);
		}
	}
	/* Category's extra column ran PP over the edge by up to 6px at 280px and
	23px at 223px, set by the longest unbroken names ("flamethrower"). */
	@container moves (width < 300px) {
		.move-table.with-category .move-name-cell {
			font-size: 0.82em;
		}
	}
	@container moves (width < 280px) {
		.move-table.with-category {
			--pkdx-badge-small: 18px;
		}
	}
	/* The name is the Info popover target: its tap area (styles.src.css,
	.pkdx-info-target::before) reaches past the row and the cell clips it, so
	it spans the row's height at the name's own width, as in TableGrid. */
	.move-name-cell {
		--pkdx-tap-pad-y: 64px;
		overflow: hidden;
	}
	.move-table th.col-right, .move-table td.col-right {
		text-align: right;
	}
	.move-table th.col-center, .move-table td.col-center {
		text-align: center;
	}
	/* Driven by moveIndex (see view.rows), not `tr:nth-child(odd)` — a
	divider row sits between real move rows and would otherwise count toward
	the alternation, shifting every row after it out of sync. */
	.row-shaded {
		background: var(--lk-surface);
	}
	/* The row/cell collapse to zero height — an absolutely positioned child
	doesn't contribute to its container's auto height, so this adds no
	spacing to the move list at all. The line floats on top of the boundary
	between the two surrounding rows instead of occupying a row of its own. */
	.evolve-divider-row {
		height: 0;
	}
	.evolve-divider-row td {
		height: 0;
		padding: 0;
		border: none;
		position: relative;
		overflow: visible;
	}
	.evolve-divider-line {
		position: absolute;
		left: 0;
		top: -3px;
		width: 100%;
		display: block;
		overflow: visible;
		pointer-events: none;
	}
	/* Exactly EvolutionTree's own connector-line style — same element (an
	SVG line), same numbers, reused rather than approximated. CSS border/
	gradient tricks can't reproduce stroke-linecap's rounded dash caps, which
	is what makes this read as small rounded-rect dots rather than a plain
	dashed line. */
	.evolve-divider-line line {
		stroke: var(--lk-text-muted);
		stroke-width: 3;
		stroke-dasharray: 2 6;
		stroke-linecap: round;
		opacity: 0.3;
	}
	/* A move picker's rows: a tap on the row picks the move (the name is its
	Info popover target, which keeps its own tap). A move the member already
	has is shown, faded, and can't be picked again. */
	.move-table.picking tr:not(.method-row):not(.evolve-divider-row) {
		cursor: pointer;
	}
	.move-table.picking tr:not(.method-row):not(.evolve-divider-row):not(.taken):hover {
		background: var(--lk-surface-hover);
	}
	.move-table tr.taken {
		cursor: default;
		opacity: 0.45;
	}
	/* A learn method heading its matches while a picker searches every tab. */
	.method-row th {
		padding-top: 8px;
		font-family: var(--lk-font-code);
		font-size: 0.7rem;
		font-weight: 600;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: var(--lk-text-muted);
	}
</style>
