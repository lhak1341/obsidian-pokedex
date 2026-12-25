<script lang="ts">
	import { TYPE_COLORS } from "../../data/constants";
	import Sprite from "./Sprite.svelte";

	// A Team member's sprite on the diagonal wash of its types: Card view's tile
	// (CardGrid's .sprite-well), so a member looks like the tile it was added
	// from. `types` are the team generation's; null (no row, or a team with no
	// generation) is a plain well.
	let { id, types }: {
		// The member's row's PokeAPI id; null without a row, for an empty well.
		id: number | null;
		types: readonly string[] | null;
	} = $props();

	const SIZE = 72;

	const washA = $derived(types?.[0] ? TYPE_COLORS[types[0]] : "var(--lk-text-faint)");
	const washB = $derived(types?.[1] ? TYPE_COLORS[types[1]] : washA);
</script>

<div class="member-well" style:width="{SIZE}px" style:height="{SIZE}px" style:--pkdx-wash-a={washA} style:--pkdx-wash-b={washB}>
	{#if id !== null}<Sprite {id} well={SIZE} />{/if}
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
</style>
