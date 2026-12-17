<script lang="ts">
	import type { Snippet } from "svelte";
	import type { InfoPopoverPosition } from "../../utils/overlayPosition";

	interface InfoPopoverState {
		open: string | null;
		pinned: boolean;
		pos: InfoPopoverPosition | null;
	}

	// Shared by AbilitiesPanel, HeldItemsPanel and MoveBrowser: the box
	// itself (position, box chrome, above/below flip), leaving content to
	// the caller via `children` — the three panels' content differs (a
	// fetch-driven loading/error/text status vs. a plain prefetched
	// description), only the box around it was ever identical. Because this
	// is a real component (not infoPopover.svelte.ts's bare runes module),
	// it can own its own scoped styles for markup it renders itself — the
	// above/below position rule no longer needs a per-caller copy.
	let { popover, children }: { popover: InfoPopoverState; children: Snippet } = $props();
</script>

{#if popover.open && popover.pos}
	<div
		class="info-popover-box"
		class:flip-above={popover.pos.side === "above"}
		class:pinned={popover.pinned}
		style="top: {popover.pos.top}px; left: {popover.pos.left}px;"
		style:--pkdx-popover-room="{popover.pos.room}px"
	>
		{@render children()}
	</div>
{/if}

<style>
	.info-popover-box {
		position: absolute;
		z-index: 50;
		/* Its text's own width, not what the screen's root has left beside the
		target; slid left only by what would pass the pane's right edge. */
		width: max-content;
		max-width: 260px;
		translate: min(0px, calc(var(--pkdx-popover-room) - 100%)) 0;
		background: var(--lk-surface);
		border: 1px solid var(--lk-border);
		border-radius: var(--lk-radius-m);
		box-shadow: var(--lk-shadow-s);
		padding: 8px 10px;
		font-family: var(--lk-font-label);
		font-size: 0.85em;
		color: var(--lk-text);
		pointer-events: none;
	}
	/* A pinned box takes taps (a tap inside it does nothing, see
	utils/infoPopoverPin.ts) so its text can be selected; a preview stays
	click-through, so the mouse crossing it never counts as leaving. */
	.info-popover-box.pinned {
		pointer-events: auto;
		user-select: text;
	}
	.info-popover-box.flip-above {
		transform: translateY(-100%);
	}
</style>
