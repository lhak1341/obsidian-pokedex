// Composes a row's base name with its form label (if any) into a
// single display string ("Alolan Rattata" vs plain "Rattata") — kept
// lowercase-with-a-leading-word-boundary rather than pre-capitalized so the
// existing text-transform: capitalize CSS convention (see CLAUDE.md's
// capitalization gotcha) still handles the actual casing, same as every
// other Pokemon name in this app; text-transform: capitalize correctly
// capitalizes each space-separated word, unlike the raw PokeAPI slug's
// hyphen ("rattata-alola" would only capitalize "Rattata-alola").
export function formatPokemonDisplayName(row: { name: string; formLabel: string | null }): string {
	return row.formLabel ? `${row.formLabel} ${row.name}` : row.name;
}

// formatPokemonDisplayName for text no CSS reaches (a Menu title, a Notice):
// each word capitalized, as text-transform: capitalize draws it elsewhere.
export function pokemonNameText(row: { name: string; formLabel: string | null }): string {
	return formatPokemonDisplayName(row).replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase());
}

// A PokeAPI slug's words, capitalized ("johto" is "Johto", "mr-mime" "Mr
// Mime"): for a slug the Data pack has no English name for. A move, ability or
// item takes moveText, abilityText or itemText (data/moveNames.ts and kin),
// which fall back to this: "kings-rock" is King’s Rock and "stick" is Leek.
// A run of hyphens is one break: a PokeAPI slug can double one, and the
// empty word between them has no letter to capitalize.
export function slugText(name: string): string {
	return name
		.split(/-+/)
		.filter((word) => word !== "")
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(" ");
}

// National Dex number as shown everywhere ("007", "1025"): zero-padded to 3
// digits, longer numbers left whole. One rule instead of a padStart at each
// of the seven display sites.
export function formatDexNumber(dexNumber: number): string {
	return String(dexNumber).padStart(3, "0");
}

// PokeAPI stores height in decimeters and weight in hectograms. The number
// alone is Card view's tile Sort value (cardView.ts's tileSortValue), so the
// tile and the Field's cell never disagree about its decimals.
export function formatHeightValue(decimeters: number): string {
	return (decimeters / 10).toFixed(1);
}

export function formatWeightValue(hectograms: number): string {
	return (hectograms / 10).toFixed(1);
}

export function formatHeight(decimeters: number): string {
	return `${formatHeightValue(decimeters)} m`;
}

export function formatWeight(hectograms: number): string {
	return `${formatWeightValue(hectograms)} kg`;
}
