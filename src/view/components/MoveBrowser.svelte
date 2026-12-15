<script lang="ts">
	import type { MoveDetail, MoveEntry } from "../../data/types";
	import { getScroller, watchSize } from "../viewportWatch";
	import type { RememberedTabs } from "../../utils/generationFallback";
	import { resolveMoveView } from "../../utils/moveRows";
	import MoveTable from "./MoveTable.svelte";
	import MoveTabs from "./MoveTabs.svelte";

	let { moves, moveDetails, useTypeIcons, useCategoryIcons, evolvesAtLevels, activeGen, remembered, onRemember }: {
		moves: MoveEntry[];
		moveDetails: Record<string, MoveDetail>;
		useTypeIcons: boolean;
		useCategoryIcons: boolean;
		// Level(s) at which this entry itself next evolves — see
		// nextEvolutionLevels in data/normalize.ts. Empty for a final-stage
		// member or an item/trade-driven evolution (no level to show).
		evolvesAtLevels: number[];
		activeGen: number;
		// The remembered method and game, owned by DetailScreen (see
		// RememberedTabs): this panel is unmounted on every prev/next load and
		// every phone or rail tab switch, so it keeps no tab state of its own.
		// resolveMoveView shows a remembered key when this entry/generation has
		// it, else the first tab, and never rewrites it.
		remembered: RememberedTabs;
		onRemember: (patch: Partial<RememberedTabs>) => void;
	} = $props();

	// The Info popovers' text. DetailLoadState.load() prefetches the whole
	// movepool up front, so a row's description (or its absence) is known by
	// the time it can be hovered.
	const describe = (name: string) => (moveDetails[name] as MoveDetail | undefined)?.description;

	const view = $derived(
		resolveMoveView(
			moves,
			activeGen,
			{ version: remembered.moveVersion, method: remembered.moveMethod },
			evolvesAtLevels,
			moveDetails,
		),
	);

	// In the phone band the list under the method tabs is at least one
	// scroller viewport tall (the `.move-list` pane query below). A browser
	// cannot scroll past the content's end, so switching to a short list
	// (Egg's 4 rows after Level-Up's 16, scrolled to the tabs) shrank the page
	// under the scroll position: it was pulled back (to 0 on a 387px phone
	// detail screen) and the tabs jumped ~210px under the finger. With this
	// room the tabs stay put through every method and version switch; a short
	// list leaves blank space below it, seen only by scrolling past it. Phone
	// band only: from 760 Moves is a bordered card beside other sections, and
	// the room showed as ~330px of empty card under a short list.
	// The scroller is PokedexApp's (getScroller). A hidden screen reads 0, so
	// the last real height is kept (watchSize).
	const scrollerOf = getScroller();
	let viewportHeight = $state(0);
	$effect(() => {
		const scroller = scrollerOf();
		if (!scroller) return;
		return watchSize(scroller, () => scroller.clientHeight, (h) => (viewportHeight = h));
	});
</script>

<!-- The section's own width, not the pane's, decides the narrow form: the
Moves panel is a tab of the whole screen on the phone, a tab beside the
identity rail from 760px and a column from 1100px. -->
<div class="move-browser">
	<div class="moves-heading-row">
		<h3 class="section-heading">Moves (G{view.shownGen}{view.shownGen !== activeGen ? ` · no G${activeGen} data` : ""})</h3>
		<MoveTabs tabs={view.versionTabs} active={view.version} onSelect={(key) => onRemember({ moveVersion: key })} compact />
	</div>
	{#if moves.length === 0}
		<p class="text-muted">No move data for this version group.</p>
	{:else}
		<MoveTabs tabs={view.methodTabs} active={view.method} onSelect={(key) => onRemember({ moveMethod: key })} />
		<div
			class="move-list"
			style:--pkdx-moves-room={viewportHeight > 0 ? `${viewportHeight}px` : undefined}
		>
			{#if view.rows.length === 0}
				<p class="text-muted">No moves for this game.</p>
			{:else}
				<MoveTable
					rows={view.rows}
					showLevel={view.showLevel}
					showCategory={view.showCategory}
					columnCount={view.columnCount}
					{useTypeIcons}
					{useCategoryIcons}
					{describe}
				/>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Duplicated from DetailScreen's own .section-heading rule — Svelte
	scopes <style> selectors per component, so DetailScreen's copy doesn't
	match this <h3> once it's rendered from here instead (see DetailScreen,
	which still owns .section-heading for every other panel's heading). */
	.section-heading {
		margin: 0 0 10px;
		padding-left: 9px;
		border-left: 3px solid var(--pkdx-accent);
		font-family: var(--lk-font-code);
		font-size: 0.7rem;
		font-weight: 600;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: var(--lk-text-muted);
		line-height: 1.3;
	}
	/* Wraps once the game toggle no longer fits beside the heading: Gen 9's
	three games (S/V, Legends: Z-A, Champions) take 249px. */
	.moves-heading-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 10px;
	}
	/* section-heading's own margin-bottom (used everywhere else it's a
	standalone block) would offset it from center against the version
	toggle's margin-less box here — zero it out and let the row's own
	margin-bottom carry the spacing instead. */
	.moves-heading-row .section-heading {
		margin-bottom: 0;
	}
	/* The `moves` container MoveTabs' compact game switcher queries. */
	.move-browser {
		container: moves / inline-size;
	}
	/* The phone band's room under the method tabs (see the script): the
	scroller's height, measured. DETAIL_PHONE_MAX_WIDTH. */
	@container pane (width < 760px) {
		.move-list {
			min-height: var(--pkdx-moves-room, 0);
		}
	}
</style>
