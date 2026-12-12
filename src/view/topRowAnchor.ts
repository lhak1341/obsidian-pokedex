import { tick } from "svelte";
import { isShown, nextFrame } from "./viewportWatch";

// The Top row anchor (CONTEXT.md): a Grid density change (the table) or a
// Card size change (Card view) re-lays a windowed browse layout out with new
// row heights, so the same scroll offset would show other Pokemon (33px rows
// put row 606 where 45px rows put row 444). The row at the top of the
// viewport is kept there: read before the change, put back after. A layout
// switch is not this: the new layout mounts afresh, with no row of its own
// to keep, and keeps only the scroller's offset.
//
// Each layout calls keepTopRow from the $effect.pre that sees its density or
// size change (inside untrack: the getters read $state), so the anchor is read
// while the DOM still holds the old layout; setting $state there does not
// update the DOM until later. What differs per layout is only what it passes:
// its list element, the selector of a drawn item (each carries data-index)
// and its own row arithmetic for an item the window does not draw
// (tableRowTop, cardRowTop).
export interface TopRowLayout {
	list: () => HTMLElement | undefined;
	scroller: () => HTMLElement | undefined;
	// A drawn item, as a child of `list`: "tr[data-index]" (a spacer row has
	// no index), ".card-tile".
	item: string;
	// Where item `index`'s row starts, from the list's top edge.
	rowTop: (index: number) => number;
}

export type TopRowAnchor = { index: number; offset: number };

// One per layout, for its whole life: a newer change stops the loop an older
// one started, and keeps that one's anchor while it is pending (settleTopRow).
export interface TopRowState {
	run: number;
	pending: TopRowAnchor | null;
}

export function topRowState(): TopRowState {
	return { run: 0, pending: null };
}

export type TopRowOutcome = "settled" | "capped" | "stopped" | "none";

// Reads the anchor now and puts it back once the layout has changed.
// Resolves "none" (nothing to keep: the list is hidden or gone, or scrolled
// to the top, where every layout already agrees), else settleTopRow's
// outcome.
export function keepTopRow(state: TopRowState, layout: TopRowLayout): Promise<TopRowOutcome> {
	const anchor = readTopRow(layout);
	if (!anchor) return Promise.resolve("none");
	return settleTopRow(state, anchor, domIo(layout));
}

// The first drawn item whose bottom edge is below the viewport's top, and how
// far its top edge sits from the viewport's (negative: partly scrolled past).
// From the DOM: in the pre-effect the window may already be derived for the
// new layout while the items drawn are still the old one's.
function readTopRow({ list, scroller, item }: TopRowLayout): TopRowAnchor | null {
	const el = list();
	const sc = scroller();
	if (!el || !sc || !isShown(el) || sc.scrollTop === 0) return null;
	const viewTop = sc.getBoundingClientRect().top;
	for (const drawn of el.querySelectorAll<HTMLElement>(`:scope > ${item}`)) {
		const rect = drawn.getBoundingClientRect();
		if (rect.bottom > viewTop) return { index: Number(drawn.dataset.index), offset: rect.top - viewTop };
	}
	return null;
}

// settleTopRow's DOM. nextLayout's two frames let the layout's watchLayout
// measure the new heights first, which rowTop then reads.
function domIo({ list, scroller, item, rowTop }: TopRowLayout): TopRowIo {
	return {
		read(index) {
			const el = list();
			const sc = scroller();
			if (!el || !sc) return null;
			const drawn = el.querySelector<HTMLElement>(`:scope > ${item}[data-index="${index}"]`);
			return {
				viewTop: sc.getBoundingClientRect().top,
				listTop: el.getBoundingClientRect().top,
				itemTop: drawn ? drawn.getBoundingClientRect().top : null,
			};
		},
		rowTop,
		scrollBy(delta) {
			const sc = scroller();
			if (sc) sc.scrollTop += delta;
		},
		async nextLayout() {
			await tick();
			const el = list();
			if (!el) return;
			await nextFrame(el);
			await nextFrame(el);
		},
	};
}

// The loop's DOM, an internal seam: keepTopRow builds it, and only this
// module's tests pass a fake. `read` gives the viewport's and list's top
// edges and the item's own top when the window draws it (else null), or null
// when the list is gone; `nextLayout` waits until the list has re-laid out.
export interface TopRowIo {
	read: (index: number) => { viewTop: number; listTop: number; itemTop: number | null } | null;
	rowTop: (index: number) => number;
	scrollBy: (delta: number) => void;
	nextLayout: () => Promise<void>;
}

export const MAX_TOP_ROW_PASSES = 4;

// Each pass puts the item back at its offset: from the drawn item when it is
// drawn, else from the row arithmetic. A jump redraws the window and
// re-measures heights, which can move the item again, so it repeats until a
// drawn item is within a pixel (two passes in practice). A newer call on the
// same `state` (another change while this one runs) stops this one, or the
// loops push the scroller toward each other's anchors in turn (probed: three
// quick Card size changes left the tile 55px off). The newer call keeps the
// older one's anchor while it is pending: the anchor it read itself comes
// from a list laid out for one frame at the old offset, a row the user never
// chose (probed: S→M→L 30ms apart ended on #272, started on #986). Only the
// run still current clears it, when it settles, caps or loses the list.
// Resolves "settled", "capped" (still moving after `maxPasses` scrolls) or
// "stopped" (superseded, or no list to read).
export async function settleTopRow(
	state: TopRowState,
	anchor: TopRowAnchor,
	io: TopRowIo,
	maxPasses = MAX_TOP_ROW_PASSES,
): Promise<"settled" | "capped" | "stopped"> {
	const run = ++state.run;
	const kept = state.pending ?? anchor;
	state.pending = kept;
	const result = await settlePasses(state, run, kept, io, maxPasses);
	if (run === state.run) state.pending = null;
	return result;
}

async function settlePasses(
	state: TopRowState,
	run: number,
	anchor: TopRowAnchor,
	io: TopRowIo,
	maxPasses: number,
): Promise<"settled" | "capped" | "stopped"> {
	for (let pass = 0; pass < maxPasses; pass++) {
		await io.nextLayout();
		if (run !== state.run) return "stopped";
		const reading = io.read(anchor.index);
		if (!reading) return "stopped";
		const itemTop = reading.itemTop ?? reading.listTop + io.rowTop(anchor.index);
		const delta = itemTop - (reading.viewTop + anchor.offset);
		if (reading.itemTop !== null && Math.abs(delta) < 1) return "settled";
		io.scrollBy(delta);
	}
	return "capped";
}
