<script lang="ts">
	import { getSpriteSource } from "../spriteSource";

	// A Pokémon's sprite by its PokeAPI id, asked for when it is drawn. One
	// already in memory is there in the first frame, so a row scrolled back into
	// the Table window doesn't flicker. Until it loads, and for good when it
	// can't, its box stays empty at full size: no spinner, letters or Notice.
	// Nothing remembers a failure, so the next one drawn for that id asks again.
	//
	// The box is --pkdx-sprite-size square, set by whatever draws it, whose
	// media and container queries can then change it.
	let { id, alt = "" }: { id: number; alt?: string } = $props();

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
</script>

{#if url}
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
</style>
