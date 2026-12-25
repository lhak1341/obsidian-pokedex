// Single source of truth for the stored images' path templates. ImageSuffix is
// the key set of imageSet.ts's table.
export type ImageSuffix = "sprite" | "artwork" | "shiny" | "shiny-artwork" | "home" | "shiny-home";

// idOrName covers both a numeric pokemon id (a regional form's own included)
// and a PokeAPI variety name (a Mega/Gigantamax form's images).
export function imagePath(idOrName: number | string, suffix: ImageSuffix): string {
	return `images/${idOrName}-${suffix}.png`;
}

// A held item's image, by its PokeAPI item name (getItemImage).
export function itemImagePath(name: string): string {
	return `items/${name}.png`;
}
