<script lang="ts">
	import { itemImagePath } from "../../data/cachePaths";
	import { fitItemImage, type ItemImageFit } from "../../utils/itemImage";
	import { contentBounds } from "../imageBounds";
	import { getScroller } from "../viewportWatch";

	// A held item's image (#68) in a square box of `size` px, scaled to fill it
	// by its opaque bounds (utils/itemImage.ts), so pixel icons and the newer
	// artwork read as one size. Asked for only once the box is near the
	// scroller's viewport: the item picker lists up to ~380 items. Until it
	// loads, and for good when it can't (offline on a cold cache), it draws
	// nothing; `reserve` keeps the empty box so a picker row's name stays in
	// line with its neighbours'.
	let { name, size, reserve, load }: {
		// The PokeAPI item name; only a holdable item (data/holdableItems.ts),
		// since the image URL follows from the name.
		name: string;
		size: number;
		reserve: boolean;
		// The repository's getItemImage.
		load: (name: string) => Promise<string>;
	} = $props();

	const scrollerOf = getScroller();
	let box = $state<HTMLElement>();
	let near = $state(false);
	let shown = $state<{ url: string; fit: ItemImageFit } | null>(null);

	$effect(() => {
		const el = box;
		const root = scrollerOf();
		if (!el || near) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) near = true;
			},
			{ root: root ?? null, rootMargin: "300px 0px" },
		);
		observer.observe(el);
		return () => observer.disconnect();
	});

	$effect(() => {
		if (!near) return;
		const item = name;
		const px = size;
		let current = true;
		shown = null;
		load(item)
			.then(async (url) => {
				const bounds = await contentBounds(itemImagePath(item), url);
				if (current && bounds) shown = { url, fit: fitItemImage(bounds, px) };
			})
			.catch(() => undefined);
		return () => {
			current = false;
		};
	});
</script>

{#if shown || reserve}
	<span class="item-image" style:--pkdx-item-box={`${size}px`} bind:this={box} aria-hidden="true">
		{#if shown}
			<img
				src={shown.url}
				alt=""
				class:pixelated={shown.fit.pixelated}
				style:left={`${shown.fit.left}px`}
				style:top={`${shown.fit.top}px`}
				style:width={`${shown.fit.width}px`}
				style:height={`${shown.fit.height}px`}
			/>
		{/if}
	</span>
{:else}
	<!-- Not loaded and nothing to reserve: a zero-size mark the observer can
	watch. -->
	<span class="item-image-probe" bind:this={box} aria-hidden="true"></span>
{/if}

<style>
	.item-image {
		position: relative;
		display: inline-block;
		flex: none;
		width: var(--pkdx-item-box);
		height: var(--pkdx-item-box);
		overflow: hidden;
		vertical-align: middle;
	}
	.item-image img {
		position: absolute;
		max-width: none;
	}
	.item-image img.pixelated {
		image-rendering: pixelated;
	}
	.item-image-probe {
		display: inline-block;
		width: 0;
		height: 0;
	}
</style>
