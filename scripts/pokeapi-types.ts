import type { MoveCategory } from "../src/data/types";

// PokeAPI's response shapes, only the fields the Data pack's builder reads.

export interface NamedApiResource {
	name: string;
	url: string;
}

export interface RawPokemon {
	id: number;
	name: string;
	height: number;
	weight: number;
	types: { slot: number; type: NamedApiResource }[];
	abilities: { ability: NamedApiResource; is_hidden: boolean; slot: number }[];
	stats: { base_stat: number; effort: number; stat: NamedApiResource }[];
	// The values from before a change, one entry per generation that was the
	// last to have them. Stats and abilities list only what changed; types the
	// whole typing. An empty list is a pokemon that never changed. past_stats
	// also has a generation-i entry for Gen 1's single "special" stat, which
	// this app does not show. A null ability is a slot that was empty then.
	past_stats: { generation: NamedApiResource; stats: RawPokemon["stats"] }[];
	past_types: { generation: NamedApiResource; types: RawPokemon["types"] }[];
	past_abilities: {
		generation: NamedApiResource;
		abilities: { ability: NamedApiResource | null; is_hidden: boolean; slot: number }[];
	}[];
	sprites: {
		front_default: string | null;
		front_shiny: string | null;
		back_default: string | null;
		back_shiny: string | null;
		other?: {
			"official-artwork"?: { front_default: string | null; front_shiny: string | null };
			// Pokémon HOME's 512px render, for every form, Mega and Gigantamax.
			home?: { front_default: string | null; front_shiny: string | null } | null;
		};
	};
	species: NamedApiResource;
	moves: {
		move: NamedApiResource;
		version_group_details: {
			level_learned_at: number;
			move_learn_method: NamedApiResource;
			version_group: NamedApiResource;
		}[];
	}[];
	// Items a wild-encountered individual of this species may be holding —
	// most species have none (empty array), not every entry has this field
	// populated. Per-game rarity % lives in version_details, surfaced via
	// normalizeHeldItemDetails, filtered to FLAVOR_TEXT_VERSION_GROUPS and
	// tagged per-rarity with its generation via VERSION_TO_GENERATION — the
	// Active Gen scoping itself happens later, at display time (see
	// utils/activeGenScope.ts), not here.
	held_items: {
		item: NamedApiResource;
		version_details: { rarity: number; version: NamedApiResource }[];
	}[];
}

export interface RawSpecies {
	id: number;
	name: string;
	gender_rate: number;
	hatch_counter: number;
	capture_rate: number;
	is_legendary: boolean;
	is_mythical: boolean;
	is_baby: boolean;
	egg_groups: NamedApiResource[];
	// Alternate forms of this species — most species have only the default
	// entry (is_default: true, pokemon.name === species.name); a Mega/Gigantamax
	// variety shows up here as an extra non-default entry with its own
	// `pokemon` resource (e.g. "charizard-mega-x"), never its own dex number
	// or species record (see deriveMegaForms in normalize.ts).
	varieties: { is_default: boolean; pokemon: NamedApiResource }[];
	flavor_text_entries: {
		flavor_text: string;
		language: NamedApiResource;
		version: NamedApiResource;
	}[];
	evolution_chain: { url: string };
	generation: NamedApiResource;
}

export interface RawEvolutionChainLink {
	species: NamedApiResource;
	evolution_details: {
		min_level: number | null;
		trigger: NamedApiResource | null;
		item: NamedApiResource | null;
		min_happiness: number | null;
		time_of_day: string;
		held_item: NamedApiResource | null;
		min_beauty: number | null;
		relative_physical_stats: number | null;
		location: NamedApiResource | null;
		known_move: NamedApiResource | null;
		party_species: NamedApiResource | null;
		gender: number | null;
		trade_species: NamedApiResource | null;
		needs_overworld_rain: boolean;
		turn_upside_down: boolean;
		// Present only on a form-divergent evolution (e.g. Meowth -> Persian has
		// two evolution_details entries: one for the regular line, one with
		// base_form: "meowth-alola" / evolved_form: "persian-alola" for the
		// Alolan line, which also happens to use a different trigger —
		// friendship instead of level). null on every entry for a species with
		// no regional-form-specific divergence (the common case — most Alolan
		// species share their evolution requirement with the base form, just
		// re-recorded per version_group). See normalizeEvolutionChain's
		// context for how these are selected per-row.
		base_form: NamedApiResource | null;
		evolved_form: NamedApiResource | null;
		// PokeAPI renamed base_form -> required_pokemon_form and evolved_form ->
		// evolved_pokemon_form (verified live, 2026-10: a fresh /evolution-chain
		// response carries ONLY these two). Everything in this repo reads base_form/evolved_form;
		// canonicalizeEvolutionChain (normalize.ts) copies the new names onto the
		// old ones first, so no reader has to know about either.
		required_pokemon_form?: NamedApiResource | null;
		evolved_pokemon_form?: NamedApiResource | null;
		// Gen 8+: the region an evolution must occur in, when that's the only
		// thing distinguishing two otherwise-identical entries (e.g. Mime Jr. ->
		// Mr. Mime vs. -> Galarian Mr. Mime, both requiring the known move
		// Mimic — neither parent nor child has its own base_form/evolved_form
		// variety here, since Mime Jr. itself has no Galarian variety; only this
		// field says which). Distinct from base_form: base_form names a
		// PokeAPI *variety* the parent must already be, region names a place
		// the evolution happens regardless of the parent's variety.
		region: NamedApiResource | null;
		// Gen 8+: Runerigus's take-damage trigger — must take at least this
		// much damage in a single hit without fainting (Galarian Yamask #562).
		min_damage_taken: number | null;
		// Hisuian forms (tagged generation-viii, legends-arceus): Hisuian
		// Qwilfish -> Overqwil requires using a specific move a number of times
		// (Barb Barrage x20 as a Strong Style move) rather than any
		// level/item/happiness condition already modeled — verified live
		// against /evolution-chain/106.
		used_move: NamedApiResource | null;
		min_move_count: number | null;
		// Gen 9: Pawmot/Rabsca/Brambleghast all require walking 1000 steps
		// (level-up trigger, no other condition) — verified live against
		// /evolution-chain responses for each.
		min_steps: number | null;
		// Gen 9: Palafin (Finizen -> Palafin) requires being in a multiplayer
		// battle, layered alongside its own min_level 38 the same way
		// needs_overworld_rain layers onto Sliggoo's min_level.
		needs_multiplayer: boolean;
		// Since mid-2026 PokeAPI records an evolution once per game that
		// changed it (Leafeon: a Moss Rock location in seven games, a Leaf
		// Stone from Sword/Shield on), tagged with the game that introduced it,
		// and marks the method current games use is_default (PokeAPI #1558).
		// Optional: fixtures from before that lack both.
		// normalize.ts prefers the is_default entry among those describing one
		// outcome.
		is_default?: boolean;
		version_group?: NamedApiResource | null;
		// Sylveon: a move of this type known (with friendship, or affection in
		// Gen 6-7). Pancham: a Pokemon of this type in the party.
		known_move_type?: NamedApiResource | null;
		min_affection?: number | null;
		party_type?: NamedApiResource | null;
		// Toxtricity: the natures that give this outcome (Amped or Low Key).
		allowed_natures?: NamedApiResource[];
		// A hidden-value roll, as an expression over the pokemon's personality
		// or encryption constant: Wurmple's Silcoon/Cascoon split (50%),
		// Tandemaus/Dunsparce's rare form (1%), Alcremie's spins (no chance).
		// Only `percentage_chance` is read.
		condition_expression?: { expression: string; percentage_chance: number | null } | null;
	}[];
	evolves_to: RawEvolutionChainLink[];
}

// A /pokemon-form/{name} response, only the part read: a form's own Pokédex
// text, which PokeAPI has for Gen 7 forms (Alolan Rattata: Sun/Moon, USUM,
// Let's Go) and none of the later regional ones yet (2026-11).
export interface RawPokemonForm {
	flavor_text_entries: RawSpecies["flavor_text_entries"];
}

export interface RawEvolutionChain {
	id: number;
	chain: RawEvolutionChainLink;
}

export interface RawAbility {
	name: string;
	effect_entries: { effect: string; short_effect: string; language: NamedApiResource }[];
}

// Same effect_entries.short_effect shape as RawAbility (verified live against
// /item/{name}) — kept as its own type rather than reusing RawAbility since
// the two are semantically distinct raw responses that happen to share a
// field shape today.
export interface RawItem {
	name: string;
	effect_entries: { effect: string; short_effect: string; language: NamedApiResource }[];
}

export interface RawMove {
	name: string;
	power: number | null;
	accuracy: number | null;
	pp: number;
	type: NamedApiResource;
	// The move's current category; PokeAPI keeps no history of it (see
	// CATEGORY_EXCEPTIONS).
	damage_class: NamedApiResource & { name: MoveCategory };
	// One entry per game a change took effect in (version_group), holding the
	// values from before it. A field that game did not change is null.
	past_values: {
		type: NamedApiResource | null;
		power: number | null;
		accuracy: number | null;
		pp: number | null;
		version_group: NamedApiResource;
	}[];
	// Unlike species' flavor_text_entries (keyed by `version`, one entry per
	// game), a move's is keyed by `version_group` (one entry per paired
	// games, e.g. "firered-leafgreen" covers both) — see normalizeMoveDetail.
	flavor_text_entries: { flavor_text: string; language: NamedApiResource; version_group: NamedApiResource }[];
}
