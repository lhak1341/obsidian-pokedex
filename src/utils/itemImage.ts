import type { ContentBounds } from "./cardView";

// Where a held item's image sits in its square box (#68): PokeAPI's item
// images are 30px pixel icons for most items and 64-160px artwork for the
// newer ones (Covert Cloak, the Legends: Z-A Mega Stones), each with its own
// margin, so every one is scaled until its opaque bounding box
// (imageBounds.ts) fills the box, and centred on that box rather than its
// canvas. `left`/`top` place the canvas's top-left corner inside the box.
export interface ItemImageFit {
	left: number;
	top: number;
	width: number;
	height: number;
	// A pixel icon keeps hard pixels when scaled; artwork is drawn smoothed.
	pixelated: boolean;
}

// The largest canvas drawn as a pixel icon: the icons are 30px, the
// smallest artwork 64px (measured over all 388 items, 2026-12-15).
const PIXEL_ICON_MAX = 32;

export function fitItemImage(bounds: ContentBounds, box: number): ItemImageFit {
	const scale = box / Math.max(bounds.width, bounds.height);
	return {
		left: box / 2 - (bounds.x + bounds.width / 2) * scale,
		top: box / 2 - (bounds.y + bounds.height / 2) * scale,
		width: bounds.canvasWidth * scale,
		height: bounds.canvasHeight * scale,
		pixelated: Math.max(bounds.canvasWidth, bounds.canvasHeight) <= PIXEL_ICON_MAX,
	};
}
