// Single source of truth for the pokemon/species/image disk-cache path
// templates, previously hand-built at a dozen+ call sites in
// PokedexRepository.ts. ImageSuffix is the key set of imageSet.ts's table.
export type ImageSuffix = "sprite" | "artwork" | "shiny" | "shiny-artwork" | "home" | "shiny-home";

// By numeric pokemon id, regional forms included (getOrFetchPokemon).
export function pokemonPath(id: number): string {
	return `pokemon/${id}.json`;
}

export function speciesPath(id: number): string {
	return `species/${id}.json`;
}

// idOrName covers both a numeric pokemon id and a PokeAPI variety name (a
// Mega/Gigantamax form's images).
export function imagePath(idOrName: number | string, suffix: ImageSuffix): string {
	return `images/${idOrName}-${suffix}.png`;
}

// Mega/Gigantamax variety forms (PokedexRepository.fetchVarietyForm).
export function megaFormPath(varietyKey: string): string {
	return `mega-forms/${varietyKey}.json`;
}

// A regional form's own Pokédex text (getOrFetchFormFlavorText), keyed by its pokemon-form name.
export function pokemonFormPath(formName: string): string {
	return `pokemon-forms/${formName}.json`;
}

export function gigantamaxFormPath(varietyKey: string): string {
	return `gigantamax-forms/${varietyKey}.json`;
}

// A held item's image, by its PokeAPI item name (getItemImage). Beside the
// item's description (`items/{name}.json`).
export function itemImagePath(name: string): string {
	return `items/${name}.png`;
}
