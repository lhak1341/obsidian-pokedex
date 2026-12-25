import frozenBulbasaur from "./__fixtures__/bulbasaur.json";
import type { RawPokemon } from "./pokeapi-types";

// The bulbasaur fixture in the shape PokeAPI serves now. The frozen response
// predates the past_* lists. Values as served 2026-12.
export const bulbasaur: RawPokemon = {
	...(frozenBulbasaur as unknown as Omit<RawPokemon, "past_stats" | "past_types" | "past_abilities">),
	past_stats: [
		{
			generation: { name: "generation-i", url: "https://pokeapi.co/api/v2/generation/1/" },
			stats: [{ base_stat: 65, effort: 0, stat: { name: "special", url: "https://pokeapi.co/api/v2/stat/9/" } }],
		},
	],
	past_types: [],
	past_abilities: [
		{
			generation: { name: "generation-iv", url: "https://pokeapi.co/api/v2/generation/4/" },
			abilities: [{ ability: null, is_hidden: true, slot: 3 }],
		},
	],
};
