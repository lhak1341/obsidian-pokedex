<script lang="ts">
	import { imagePath } from "../../data/cachePaths";
	import { type ContentBounds, fitSprite } from "../../utils/cardView";
	import { contentBounds } from "../imageBounds";
	import { getSpriteSource } from "../spriteSource";

	// A Pokémon's sprite by its PokeAPI id, asked for when it is drawn. One
	// already in memory is there in the first frame, so a row scrolled back into
	// the Table window doesn't flicker. Until it loads, and for good when it
	// can't, its box stays empty at full size: no spinner or Notice. Nothing
	// remembers a failure, so the next one drawn for that id asks again.
	//
	// With `letters`, the box shows them once the sprite has failed, never while
	// it loads. `title` is on the box in every state, so its hover name doesn't
	// wait for the image. Neither is drawn with `well`.
	//
	// The box is --pkdx-sprite-size square, set by whatever draws it, whose
	// media and container queries can then change it.
	//
	// With `well`, the parent is a positioned square of that many px instead
	// (Card view's tile), and the sprite is placed in it by its opaque box
	// (fitSprite, at `zoom`). It is drawn only once that box is measured, so it
	// never jumps from canvas-centred to box-centred; one measured before is
	// there in the first frame. One that can't be measured counts as failed.
	let { id, alt = "", title, letters = null, well = null, zoom = 1 }: {
		id: number;
		alt?: string;
		title?: string;
		letters?: string | null;
		well?: number | null;
		zoom?: number;
	} = $props();

	const source = getSpriteSource();
	// The last sprite this component waited for, with its id: when `id`
	// changes, the previous Pokémon's sprite must not stay up under the new one.
	let loaded = $state.raw<{ id: number; url: string } | null>(null);
	// The id whose sprite failed while this component drew it.
	let failedId = $state<number | null>(null);
	const url = $derived(source.heldSprite(id) ?? (loaded?.id === id ? loaded.url : null));

	$effect(() => {
		const asked = id;
		if (source.heldSprite(asked)) return;
		let current = true;
		source.getSprite(asked).then(
			(answer) => {
				if (current) loaded = { id: asked, url: answer };
			},
			() => {
				if (current) failedId = asked;
			},
		);
		return () => {
			current = false;
			// Coming back to this id asks again, so its letters wait again.
			failedId = null;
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
	<img src={url} {alt} {title} class="sprite" />
{:else if letters !== null && failedId === id}
	<span class="sprite letters" {title} aria-hidden={title ? undefined : "true"}>{letters}</span>
{:else}
	<span class="sprite" {title}></span>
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
	.sprite.letters {
		font-size: 0.7em;
		line-height: var(--pkdx-sprite-size);
		text-align: center;
		text-transform: capitalize;
		color: var(--lk-text-muted);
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
