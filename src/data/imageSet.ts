import type { ImageSuffix } from "./cachePaths";

// The four images a Pokemon (or a Mega/Gigantamax variety) can own, as the
// repository loads them. Named once here; it used to be written inline at four
// sites.
export interface ImageBundle {
	sprite: string | null;
	artwork: string | null;
	shiny: string | null;
	shinyArtwork: string | null;
}

const SPRITES_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";

// Each cache suffix's bundle field and folder on PokeAPI's image host. A Record
// over ImageSuffix, so adding a suffix to that union without a row here fails
// typecheck. HOME renders fill the same large-portrait slot as artwork, under
// their own cache paths, so switching style never serves the other render.
const IMAGE_SET: Record<ImageSuffix, { field: keyof ImageBundle; folder: string }> = {
	sprite: { field: "sprite", folder: "pokemon" },
	artwork: { field: "artwork", folder: "pokemon/other/official-artwork" },
	shiny: { field: "shiny", folder: "pokemon/shiny" },
	"shiny-artwork": { field: "shinyArtwork", folder: "pokemon/other/official-artwork/shiny" },
	home: { field: "artwork", folder: "pokemon/other/home" },
	"shiny-home": { field: "shinyArtwork", folder: "pokemon/other/home/shiny" },
};

// Where PokeAPI keeps an image, from the Pokémon's or form's PokeAPI id alone.
// The Data pack's builder checks it against every URL PokeAPI lists, and
// pack.json names the exceptions.
export function imageUrl(id: number, suffix: ImageSuffix): string {
	return `${SPRITES_BASE}/${IMAGE_SET[suffix].folder}/${id}.png`;
}

// The same for a held item's image, by its PokeAPI item name.
export function itemImageUrl(name: string): string {
	return `${SPRITES_BASE}/items/${name}.png`;
}

// Which large render the portrait shows: ViewSettings.spriteStyle minus
// "sprite", which shows the sprite and reads artwork for nothing else.
export type PortraitRender = "official-artwork" | "home";

export function portraitRenderFor(style: "official-artwork" | "home" | "sprite"): PortraitRender {
	return style === "home" ? "home" : "official-artwork";
}

// The bundle field an image fills: artwork and HOME share theirs.
export function imageField(suffix: ImageSuffix): keyof ImageBundle {
	return IMAGE_SET[suffix].field;
}

// The images a detail screen loads past its sprite, for the chosen render.
// Only these are fetched and stored, never both renders.
export function largeImageSuffixes(render: PortraitRender): ImageSuffix[] {
	return render === "home" ? ["home", "shiny", "shiny-home"] : ["artwork", "shiny", "shiny-artwork"];
}
