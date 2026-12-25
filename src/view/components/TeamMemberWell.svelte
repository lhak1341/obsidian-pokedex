<script lang="ts">
	import { TYPE_COLORS } from "../../data/constants";
	import { type ContentBounds, fitSprite } from "../../utils/cardView";
	import { contentBounds } from "../imageBounds";

	// A Team member's sprite on the diagonal wash of its types: Card view's tile
	// (CardGrid's .sprite-well), so a member looks like the tile it was added
	// from. `types` are the team generation's; null (no row, or a team with no
	// generation) is a plain well.
	let { uri, cachePath, types }: {
		uri: string | null;
		// The sprite's cache path, what its measured box is remembered by.
		cachePath: string | null;
		types: readonly string[] | null;
	} = $props();

	const SIZE = 72;

	let measured = $state.raw<{ uri: string; bounds: ContentBounds | null } | null>(null);
	$effect(() => {
		const url = uri;
		if (!url) return;
		const done = (bounds: ContentBounds | null) => {
			if (url === uri) measured = { uri: url, bounds };
		};
		contentBounds(cachePath ?? url, url).then(done, () => done(null));
	});
	const fit = $derived(
		measured && measured.uri === uri
			? measured.bounds
				? fitSprite(measured.bounds, SIZE)
				: { scale: 0, left: 0, top: 0, width: SIZE, height: SIZE }
			: null,
	);
	const washA = $derived(types?.[0] ? TYPE_COLORS[types[0]] : "var(--lk-text-faint)");
	const washB = $derived(types?.[1] ? TYPE_COLORS[types[1]] : washA);
</script>

<div class="member-well" style:width="{SIZE}px" style:height="{SIZE}px" style:--pkdx-wash-a={washA} style:--pkdx-wash-b={washB}>
	{#if uri && fit}
		<img
			src={uri}
			alt=""
			class="member-sprite"
			class:smooth={!Number.isInteger(fit.scale)}
			style:left="{fit.left}px"
			style:top="{fit.top}px"
			style:width="{fit.width}px"
			style:height="{fit.height}px"
		/>
	{/if}
</div>

<style>
	.member-well {
		position: relative;
		flex: none;
		overflow: hidden;
		border-radius: 10px;
		background: linear-gradient(
			135deg,
			color-mix(in srgb, var(--pkdx-wash-a) 26%, transparent) 50%,
			color-mix(in srgb, var(--pkdx-wash-b) 26%, transparent) 50%
		);
	}
	/* !important: Obsidian's `.view-content img { max-width: 100% }` outranks a
	scoped class (as Sprite.svelte's .placed-sprite). */
	.member-sprite {
		position: absolute;
		max-width: none !important;
		max-height: none !important;
		image-rendering: pixelated;
	}
	.member-sprite.smooth {
		image-rendering: auto;
	}
</style>
