import { imagePath, type ImageSuffix } from "../src/data/cachePaths";
import type { RawPokemon } from "./pokeapi-types";

// The RawPokemon.sprites fields SOURCE_URL reads.
export type ImageSources = Pick<RawPokemon["sprites"], "front_default" | "front_shiny" | "other">;

// Which RawPokemon.sprites field holds each image. A form without a HOME render
// falls back to its artwork.
const SOURCE_URL: Record<ImageSuffix, (s: ImageSources) => string | null> = {
	sprite: (s) => s.front_default,
	artwork: (s) => s.other?.["official-artwork"]?.front_default ?? null,
	shiny: (s) => s.front_shiny,
	"shiny-artwork": (s) => s.other?.["official-artwork"]?.front_shiny ?? null,
	home: (s) => s.other?.home?.front_default ?? s.other?.["official-artwork"]?.front_default ?? null,
	"shiny-home": (s) => s.other?.home?.front_shiny ?? s.other?.["official-artwork"]?.front_shiny ?? null,
};

export const ALL_IMAGE_SUFFIXES = Object.keys(SOURCE_URL) as ImageSuffix[];

export interface ImageRequest {
	suffix: ImageSuffix;
	url: string | null;
	relPath: string;
}

// The URL PokeAPI lists and the cache path of each requested suffix: what the
// builder checks the plugin's own imageUrl against.
export function imageRequests(
	key: number | string,
	sprites: ImageSources,
	suffixes: readonly ImageSuffix[] = ALL_IMAGE_SUFFIXES,
): ImageRequest[] {
	return suffixes.map((suffix) => ({ suffix, url: SOURCE_URL[suffix](sprites), relPath: imagePath(key, suffix) }));
}
