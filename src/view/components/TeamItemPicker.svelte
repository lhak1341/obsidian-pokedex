<script lang="ts">
	import { holdableItem } from "../../data/holdableItems";
	import { resolveItemPicker } from "../../utils/itemPicker";
	import { formatItemName } from "../../utils/pokemonDisplay";
	import { createInfoDescription } from "../infoDescription.svelte";
	import { getScroller, watchSize } from "../viewportWatch";
	import Icon from "./Icon.svelte";
	import ItemImage from "./ItemImage.svelte";
	import InfoPopoverBox from "./InfoPopoverBox.svelte";

	// A Team member's held-item picker (CONTEXT.md "Team member"): every item
	// that exists in the team's generation (utils/itemPicker.ts), grouped,
	// with a search, each with an Info popover of its effect from the items
	// table (offline). A tap picks; the Team screen writes it and closes the
	// picker. At phone width the Team screen shows it alone, as a full-screen
	// sheet, as it does the move picker.
	let { memberLabel, generation, current, sheet, loadItemImage, onPick, onRemove, onClose }: {
		memberLabel: string;
		generation: number;
		// The item written in the note, or null: offered as Remove, and its row
		// (if listed) shown as chosen.
		current: string | null;
		// Drawn as the whole screen (the phone band): its header sticks.
		sheet: boolean;
		// Each row's image (the repository's getItemImage), asked for once the
		// row nears the viewport (ItemImage).
		loadItemImage: (name: string) => Promise<string>;
		onPick: (item: string) => void;
		onRemove: () => void;
		onClose: () => void;
	} = $props();

	const uid = $props.id();

	// View state, not saved: a picker opens with no search.
	let query = $state("");
	const view = $derived(resolveItemPicker(generation, query));

	const popover = createInfoDescription((name) => Promise.resolve(holdableItem(name)?.effect ?? null));
	const currentLabel = $derived(current === null ? null : (holdableItem(current)?.label ?? formatItemName(current)));

	// As a sheet, the list keeps a scroller viewport of room, as the move
	// picker's does: a search down to a short list would otherwise shrink the
	// page under the scroll position (src/view/CLAUDE.md).
	const scrollerOf = getScroller();
	let viewportHeight = $state(0);
	$effect(() => {
		const scroller = scrollerOf();
		if (!scroller || !sheet) return;
		return watchSize(scroller, () => scroller.clientHeight, (h) => (viewportHeight = h));
	});
</script>

<section class="item-picker" class:sheet aria-labelledby={`${uid}-title`}>
	<header class="picker-header">
		<div class="picker-title">
			<h3 id={`${uid}-title`}>{currentLabel ? `Replace ${currentLabel}` : "Choose a held item"}</h3>
			<span class="picker-subtitle">{memberLabel} · Gen {generation}</span>
		</div>
		<div class="picker-actions">
			{#if current !== null}
				<button type="button" class="lk-button" onclick={onRemove}>Remove</button>
			{/if}
			<button type="button" class="lk-button" onclick={onClose}>Done</button>
		</div>
	</header>
	<input type="search" class="picker-search" placeholder="Search items..." aria-label="Search items" bind:value={query} />
	<div class="picker-list" style:--pkdx-items-room={sheet && viewportHeight > 0 ? `${viewportHeight}px` : undefined}>
		{#if view.groups.length === 0}
			<p class="text-muted">No items match.</p>
		{/if}
		{#each view.groups as group (group.label)}
			<h4 class="item-group">{group.label}</h4>
			<ul class="item-options">
				{#each group.items as item (item.name)}
					<li class="item-option">
						<button
							type="button"
							class="item-pick"
							class:current={item.name === current}
							aria-pressed={item.name === current}
							onclick={() => onPick(item.name)}
						><ItemImage name={item.name} size={24} reserve={true} load={loadItemImage} />{item.label}</button>
						<span class="pkdx-info-target item-info" {...popover.target(item.name)}
							><Icon name="info" size={14} strokeWidth={2} /><span class="visually-hidden">About {item.label}</span></span
						>
					</li>
				{/each}
			</ul>
		{/each}
	</div>
</section>

<InfoPopoverBox popover={popover}>
	{popover.body}
</InfoPopoverBox>

<style>
	.item-picker {
		width: 100%;
		padding: var(--lk-space-3);
		border: 1px solid var(--lk-border-strong);
		border-radius: var(--lk-radius-m);
	}
	/* The whole screen: no card around it, and its header (with Done) stays
	in reach while the list scrolls, as the move picker's does. */
	.item-picker.sheet {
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
	.item-picker.sheet .picker-header {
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
	.picker-actions {
		display: flex;
		gap: var(--lk-space-2);
	}
	h3 {
		margin: 0;
		font-size: 1.1em;
	}
	/* The member's name as PokeAPI has it. */
	.picker-subtitle {
		color: var(--lk-text-muted);
		font-size: 0.85em;
		text-transform: capitalize;
	}
	.picker-search {
		width: 100%;
		margin-bottom: var(--lk-space-2);
	}
	.picker-list {
		min-height: var(--pkdx-items-room, 0);
	}
	.item-group {
		margin: var(--lk-space-2) 0 var(--lk-space-1);
		font-size: 0.75em;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--lk-text-muted);
	}
	/* Two columns where there's room, one on a phone. */
	.item-options {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
		gap: 2px var(--lk-space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.item-option {
		display: flex;
		align-items: center;
		min-width: 0;
	}
	/* button.item-pick: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	button.item-pick {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: var(--lk-space-2);
		min-width: 0;
		height: auto;
		min-height: 0;
		padding: var(--lk-space-1) var(--lk-space-2);
		border: 1px solid transparent;
		border-radius: var(--lk-radius-s);
		background: transparent;
		box-shadow: none;
		color: var(--lk-text);
		text-align: left;
		cursor: pointer;
	}
	button.item-pick:hover {
		background: var(--lk-surface-hover);
	}
	button.item-pick.current {
		border-color: var(--lk-accent);
	}
	/* The "i" is an icon, not text: no dotted underline. */
	.item-info {
		display: inline-flex;
		padding: var(--lk-space-1);
		color: var(--lk-text-muted);
		text-decoration: none;
	}
	/* The info icon's name for a screen reader. Not aria-label, here or on
	any box around it: Obsidian draws the nearest aria-label as a hover
	tooltip, a second box over the Info popover (so the picker is named by
	its heading, aria-labelledby). */
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
