import { bundledPack } from "./bundledPack";

// Every Pokémon a Team member can be (each browse row: a species' default
// variety, a Regional form or an Alternate form), by its PokeAPI `pokemon.name`, whatever
// generations are on. So the Team screen tells a misspelt member from one whose
// generation is off. generationTables.test.ts checks them against GENERATIONS
// and the hand-kept form tables.

export interface KnownPokemon {
	id: number;
	// The one its browse row has: the dex range's for a species, the form's own
	// for a Regional or Alternate form.
	generation: number;
	// Its species' name, which a default variety's own can add to ("deoxys" for
	// deoxys-normal).
	species: string;
}

let byName: ReadonlyMap<string, KnownPokemon> | null = null;

export function knownPokemon(): ReadonlyMap<string, KnownPokemon> {
	byName ??= new Map(bundledPack.records("rows").map((row) => [row.pokemonName, { id: row.id, generation: row.generationId, species: row.name }]));
	return byName;
}

// The generation a Pokémon name is scoped by, or null for a name the pack has
// no row for (misspelt, or newer than the pack).
export function knownGeneration(name: string): number | null {
	return knownPokemon().get(name)?.generation ?? null;
}
