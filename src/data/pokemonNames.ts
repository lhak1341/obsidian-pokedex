import namesData from "./pokemonNames.json";

// Every Pokémon a Team member can be (a browse row: each species' default
// variety and each Regional form), by its PokeAPI `pokemon.name`, from
// scripts/generate-pokemon-names.ts. Committed rather than fetched, so the
// Team screen tells a misspelt member from a turned-off generation with nothing
// loaded at all. generationTables.test.ts checks it against GENERATIONS and
// REGIONAL_FORMS, committed-pack.test.ts against the Data pack's rows.

// name -> [PokeAPI pokemon id, the generation its browse row has]:
// the dex range's for a species, the form's own for a Regional form.
export type PokemonNameTable = Record<string, [id: number, generation: number]>;

// JSON imports type tuples as number[]; generationTables.test.ts checks the shape.
export const POKEMON_NAMES: Readonly<PokemonNameTable> = namesData as unknown as PokemonNameTable;

// The generation a Pokémon name is scoped by, or null for a name not in the
// table (misspelt, or newer than the table).
export function knownGeneration(name: string): number | null {
	return Object.prototype.hasOwnProperty.call(POKEMON_NAMES, name) ? (POKEMON_NAMES[name]?.[1] ?? null) : null;
}
