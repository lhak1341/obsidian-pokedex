import { describeForHover } from "../utils/hoverDescriptionText";
import { createInfoPopover } from "./infoPopover.svelte";

// Shared by BrowseScreen, AbilitiesPanel, HeldItemsPanel and the Team pickers:
// an Info popover whose text is its open name's description. `body` is that
// text ("" while closed) — callers render it as is.
export function createInfoDescription(getDescription: (name: string) => string | null, offsetY = 6) {
	const popover = createInfoPopover(offsetY);
	const body = $derived(popover.open === null ? "" : describeForHover(getDescription(popover.open)));

	return {
		get open() {
			return popover.open;
		},
		get pos() {
			return popover.pos;
		},
		get pinned() {
			return popover.pinned;
		},
		get body() {
			return body;
		},
		target: popover.target,
	};
}
