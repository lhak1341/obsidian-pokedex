<script lang="ts">
	import { imagePath } from "../../data/cachePaths";
	import { type ContentBounds, fitSprite } from "../../utils/cardView";
	import { contentBounds } from "../imageBounds";
	import { getSpriteSource } from "../spriteSource";

	// A Pokémon's sprite by its PokeAPI id, asked for when it is drawn. One
	// already in memory is there in the first frame, so a row scrolled back into
	// the Table window doesn't flicker. Until it loads, and for good when it
	// can't, its box stays empty at full size: no spinner, letters or Notice.
	// Nothing remembers a failure, so the next one drawn for that id asks again.
	//
	// The box is --pkdx-sprite-size square, set by whatever draws it, whose
	// media and container queries can then change it.
	//
	// With `well`, the parent is a positioned square of that many px instead
	// (Card view's tile), and the sprite is placed in it by its opaque box
	// (fitSprite, at `zoom`). It is drawn only once that box is measured, so it
	// never jumps from canvas-centred to box-centred; one measured before is
	// there in the first frame. One that can't be measured counts as failed.
	let { id, alt = "", well = null, zoom = 1 }: {
		id: number;
		alt?: string;
		well?: number | null;
		zoom?: number;
	} = $props();

	const source = getSpriteSource();
	// The last sprite this component waited for, with its id: when `id`
	// changes, the previous Pokémon's sprite must not stay up under the new one.
	let loaded = $state.raw<{ id: number; url: string } | null>(null);
	const url = $derived(source.heldSprite(id) ?? (loaded?.id === id ? loaded.url : null));

	$effect(() => {
		const asked = id;
		if (source.heldSprite(asked)) return;
		let current = true;
		source.getSprite(asked).then(
			(answer) => {
				if (current) loaded = { id: asked, url: answer };
			},
			() => undefined,
		);
		return () => {
			current = false;
		};
	});

	const placed = $derived(well !== null);
	const path = $derived(imagePath(id, "sprite"));
	// The box this component waited for, by path as `loaded` is by id. Null
	// bounds are an answer ("nothing opaque"); undefined is "not measured yet".
	let measured = $state.raw<{ path: string; bounds: ContentBounds | null } | null>(null);
	const bounds = $derived.by(() => {
		const held = contentBounds.held(path);
		if (held !== undefined) return held;
		return measured?.path === path ? measured.bounds : undefined;
	});
	const fit = $derived(well === null || bounds === undefined ? null : fitSprite(bounds, well, zoom));

	$effect(() => {
		const asked = path;
		if (!placed || !url || contentBounds.held(asked) !== undefined) return;
		let current = true;
		contentBounds(asked, url).then(
			(answer) => {
				if (current) measured = { path: asked, bounds: answer };
			},
			() => undefined,
		);
		return () => {
			current = false;
		};
	});
</script>

{#if placed}
	{#if url && fit}
		<img
			src={url}
			{alt}
			class="placed-sprite"
			class:smooth={!Number.isInteger(fit.scale)}
			style:left="{fit.left}px"
			style:top="{fit.top}px"
			style:width="{fit.width}px"
			style:height="{fit.height}px"
		/>
	{/if}
{:else if url}
	<img src={url} {alt} class="sprite" />
{:else}
	<span class="sprite"></span>
{/if}

<style>
	.sprite {
		display: inline-block;
		flex: none;
		width: var(--pkdx-sprite-size);
		height: var(--pkdx-sprite-size);
		object-fit: contain;
		image-rendering: pixelated;
	}
	/* !important: Obsidian's `.view-content img { max-width: 100% }` outranks a
	scoped class (see TableGrid's .sprite-preview). Native or whole-number
	zoomed pixels (a large Card size's 2×) stay crisp; a sprite scaled down to
	fit is smoothed. */
	.placed-sprite {
		position: absolute;
		max-width: none !important;
		max-height: none !important;
		image-rendering: pixelated;
		pointer-events: none;
	}
	.placed-sprite.smooth {
		image-rendering: auto;
	}
</style>
