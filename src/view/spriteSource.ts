import { getContext, setContext } from "svelte";
import type { PokedexRepository } from "../data/PokedexRepository";

// Where Sprite.svelte gets its images: the repository's two sprite reads.
// PokedexApp provides it through this context, so whatever draws a sprite
// passes an id and nothing hands loaders down through the screens.
export type SpriteSource = Pick<PokedexRepository, "heldSprite" | "getSprite">;

const SPRITE_SOURCE_CONTEXT = Symbol("pkdx-sprite-source");

// Call during PokedexApp's init, before any screen mounts.
export function provideSpriteSource(source: SpriteSource): void {
	setContext<SpriteSource>(SPRITE_SOURCE_CONTEXT, source);
}

// Call during component init, as any getContext.
export function getSpriteSource(): SpriteSource {
	const source = getContext<SpriteSource | undefined>(SPRITE_SOURCE_CONTEXT);
	if (!source) throw new Error("getSpriteSource() called outside PokedexApp (provideSpriteSource)");
	return source;
}
