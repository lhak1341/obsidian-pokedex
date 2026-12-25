import type { FontRoleSettings } from "@lhak/style/obsidian-helpers/font-roles";
import type { LayoutByWidthClass } from "../utils/browseLayout";
import type { CardSizeByWidthClass } from "../utils/cardView";

// --- Raw PokeAPI response shapes (subset of fields we actually use) ---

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

// One learnable move as the cache stores it: the three fields normalizeMoves
// reads from each of PokeAPI's version_group_details, as a tuple, already
// filtered to MOVE_VERSION_GROUPS. PokeAPI's own shape (a NamedApiResource,
// url included, per field, plus `order` and `enhancement_level`) made moves
// 124 of the 145 MB a table load held for 1,025 pokemon; this is 17.
export interface StoredMove {
	name: string;
	details: [versionGroup: string, learnMethod: string, levelLearnedAt: number][];
}

// A /pokemon response as PokedexRepository caches and holds it (toStoredPokemon
// in normalize.ts builds it): everything but moves stays PokeAPI's shape. Every
// normalize function that reads a pokemon takes this, not RawPokemon, which is
// only what PokeApiClient returns. Reading a new move field means extending
// StoredMove AND adding an isStale check (src/data/CLAUDE.md): records already
// cached lack it. `moveVersionGroups` is the set `moves` was cut to, so a
// version group added to MOVE_VERSION_GROUPS later refetches a record that
// lacks it (storedMovesAreStale) instead of leaving its tab empty.
export type StoredPokemon = Omit<RawPokemon, "moves"> & { moves: StoredMove[]; moveVersionGroups: string[] };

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
		// currentFormSuffix parameter for how these are selected per-row.
		base_form: NamedApiResource | null;
		evolved_form: NamedApiResource | null;
		// PokeAPI renamed base_form -> required_pokemon_form and evolved_form ->
		// evolved_pokemon_form (verified live, 2026-10: a fresh /evolution-chain
		// response carries ONLY these two; a cache written earlier carries only
		// the old pair). Everything in this repo reads base_form/evolved_form;
		// canonicalizeEvolutionChain (normalize.ts) copies the new names onto the
		// old ones at the repository seam so no reader has to know about either.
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
		// Optional: fixtures and caches from before that lack both.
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

// --- Normalized shapes used by the UI layer ---

export interface StatBlock {
	hp: number;
	attack: number;
	defense: number;
	specialAttack: number;
	specialDefense: number;
	speed: number;
}

// Six values (base stats, or the EVs each stat yields) for every generation:
// today's, and the older ones PokeAPI dates. `throughGen` is the last
// generation an entry's values held in, earliest entry first, and `values`
// has only the stats that changed after it. Read through resolveDatedStats
// (utils/stats.ts), never directly.
export interface DatedStats {
	current: StatBlock;
	past: { throughGen: number; values: Partial<StatBlock> }[];
}

// An ability as a Pokémon has it: the Abilities panel lists the regular ones
// and the hidden one apart.
export interface AbilityEntry {
	name: string;
	isHidden: boolean;
}

// Abilities for every generation, by slot. `throughGen` is the last generation
// an entry's slots held in, earliest entry first, and like DatedStats an entry
// lists only the slots that changed; a null name is a slot that was empty then.
// Read through resolveDatedAbilities (utils/abilities.ts), never directly.
export interface DatedAbilities {
	current: (AbilityEntry & { slot: number })[];
	past: { throughGen: number; slots: { slot: number; name: string | null; isHidden: boolean }[] }[];
}

// A typing (type names in slot order) for every generation, the same way:
// `throughGen` is the last generation an entry's typing held in, earliest entry
// first, and unlike DatedStats each entry is the whole typing. Read through
// resolveDatedTypes (utils/typing.ts), never directly.
export interface DatedTypes {
	current: string[];
	past: { throughGen: number; types: string[] }[];
}

export interface EvolutionNode {
	// PokeAPI's own numeric pokemon id for whichever form this node
	// represents — the species' default-variety id for a regular node, or a
	// variety's own id (e.g. 10104 for ninetales-alola) when the chain was
	// normalized for a regional-form-aware traversal (see
	// normalizeEvolutionChain's currentFormSuffix parameter). Always safe to
	// pass straight into PokedexRepository fetch calls either way — once
	// PokedexRepository has run resolveEvolutionVarietyIds over the chain.
	id: number;
	// Only on a chain straight out of normalizeEvolutionChain: the variety
	// ("rattata-alola") whose pokemon id the raw chain didn't give, so `id`
	// is still the species' default id. resolveEvolutionVarietyIds removes it.
	varietyName?: string;
	// Same split as PokedexTableRow: the National Dex number ("No. 038"),
	// identical for every variety of a species — id above is what's actually
	// fetched/clicked/keyed-by, dexNumber is what's displayed. See
	// buildEvolutionNode in normalize.ts.
	dexNumber: number;
	name: string;
	// Human label for a regional-form node ("Alolan"), or, once
	// resolveEvolutionVarietyIds has run, the variety suffix that tells
	// siblings of one species apart ("midnight" Lycanroc); else null.
	// Composes like PokedexTableRow.formLabel: see formatPokemonDisplayName.
	formLabel: string | null;
	minLevel: number | null;
	trigger: string | null;
	item: string | null;
	minHappiness: number | null;
	timeOfDay: string | null;
	heldItem: string | null;
	minBeauty: number | null;
	relativePhysicalStats: number | null;
	location: string | null;
	knownMove: string | null;
	partySpecies: string | null;
	gender: number | null;
	// The specific species that must be traded for (Gen 5+, e.g. Karrablast <->
	// Shelmet) — distinct from heldItem, which is the item carried during a
	// generic trade evolution. Mutually exclusive with heldItem in practice.
	tradeSpecies: string | null;
	// Gen 6+ level-up conditions (Sliggoo -> Goodra needs rain; Inkay ->
	// Malamar needs the device held upside down) — independent boolean
	// suffixes layered onto whatever base label matched, same treatment as
	// gender/timeOfDay below.
	needsOverworldRain: boolean;
	turnUpsideDown: boolean;
	// Gen 8+ independent suffixes, same layering treatment as the two above —
	// see RawEvolutionChainLink.evolution_details for what each means.
	region: string | null;
	minDamageTaken: number | null;
	// Hisuian Qwilfish -> Overqwil's use-move condition — see
	// RawEvolutionChainLink.evolution_details.used_move/min_move_count.
	usedMove: string | null;
	minMoveCount: number | null;
	// Gen 9+ independent conditions — see
	// RawEvolutionChainLink.evolution_details.min_steps/needs_multiplayer.
	minSteps: number | null;
	knownMoveType: string | null;
	minAffection: number | null;
	partyType: string | null;
	needsMultiplayer: boolean;
	// Toxtricity's nature split (RawEvolutionChainLink allowed_natures);
	// empty when any nature evolves.
	allowedNatures: string[];
	// The odds of a hidden-value roll (condition_expression), null when the
	// evolution has none or PokeAPI gives no odds (Alcremie's spins).
	chancePercent: number | null;
	children: EvolutionNode[];
}

export interface MoveEntry {
	name: string;
	levelLearnedAt: number;
	learnMethod: string;
	versionGroup: string;
}

// CONTEXT.md "Move category".
export type MoveCategory = "physical" | "special" | "status";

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

// A move's values from before the game named by versionGroup changed them
// (RawMove.past_values). null reads as "no older value known": the game left the
// field alone, or it had no power or accuracy before (PokeAPI's 0, as in a
// current value). The two cannot be told apart.
export interface MovePastValues {
	versionGroup: string;
	type: string | null;
	power: number | null;
	accuracy: number | null;
	pp: number | null;
}

// PokeAPI's values only, current and dated. What one game shows is resolved
// when the move view resolves a row (resolveMoveForGame), never saved here.
export interface MoveDetail {
	type: string;
	category: MoveCategory;
	// null is "none", drawn as "-". PokeAPI writes some of these as 0, which
	// normalizeMoveDetail reads as null.
	power: number | null;
	accuracy: number | null;
	pp: number;
	pastValues: MovePastValues[];
	// FRLG-specific description (see MOVE_DESCRIPTION_VERSION_GROUP) shown as
	// a hover tooltip on the move name — null when this move has no English
	// FRLG flavor text entry at all (rare; PokeAPI gap, not a fetch failure).
	description: string | null;
}

// One Chain member (CONTEXT.md): what the Entry load's extras stage
// (PokedexRepository.loadEntryExtras) hands over for each evolution-chain id,
// fetched by id whatever the browsed range, so a partner outside it (Pichu on
// Pikachu's screen while browsing Gen 1) still gets its types. A member that
// fails is { typesAllGens: { current: [], past: [] } } on its own. Its card
// asks for the sprite by the same id (Sprite.svelte).
export interface ChainMember {
	// `types` exists only once scopeChainMembers has applied the Active Gen.
	typesAllGens: DatedTypes;
}

export interface EvYieldEntry {
	stat: keyof StatBlock;
	amount: number;
}

// Lightweight row shown in the browse table; cheap to keep ~400 of in memory.
// Carries ability names (not their descriptions) so the table's ability
// filter doesn't require a separate fetch per Pokemon. Also carries a few
// species-level fields (catchRate, hatchCounter) so those can be shown as
// optional table columns without a per-row detail fetch.
export type PokemonRarity = "normal" | "legendary" | "mythical";

export interface PokedexTableRow {
	// PokeAPI's own numeric pokemon id — the fetch/cache key and the sort
	// tiebreaker within a shared dexNumber, NOT what's shown as "No. XXX" or
	// what row-visibility/search-by-number/range filtering key off (see
	// dexNumber below). A regional-form row's id is its own variety pseudo-id
	// (e.g. 10091 for rattata-alola), never the base species' id.
	id: number;
	// The National Dex number ("No. 019") — identical across a species'
	// default row and every regional-form row it has, unlike id above. This
	// is what search-by-number, dex-range display, and the Traits filter's
	// FOSSIL_IDS lookup should compare against.
	dexNumber: number;
	name: string;
	// Human label for a regional/alternate form ("Alolan"), null for a
	// species' default row — see formatPokemonDisplayName in
	// utils/pokemonDisplay.ts for how this composes with `name` for display.
	formLabel: string | null;
	// PokeAPI's own pokemon.name, the variety slug ("rattata-alola",
	// "deoxys-normal"): unlike `name` above, unique per row. A Team member
	// (CONTEXT.md) is written as this, so a team note finds its rows by it.
	pokemonName: string;
	// Precomputed generation membership for the enabledGenerations
	// row-visibility filter: a default row's is derived from dexNumber
	// falling inside a GENERATIONS range (today's behavior); a regional-form
	// row's is its form's own (deriveRegionalForms' generationId), since a form
	// belongs to whichever generation actually introduced it (Alolan forms
	// are Gen 7) regardless of its base species' original dex number/gen —
	// disabling Gen 7 should hide Alolan Rattata even with Gen 1 enabled.
	generationId: number;
	// Typing for every generation, like statsAllGens below: `types` exists only
	// on an Active Gen row.
	typesAllGens: DatedTypes;
	// Base stats and EVs yielded (0 for a stat that yields none), for every
	// generation like heldItemsAllGens below: `stats` and `evYield` exist only on an
	// Active Gen row (utils/activeGenScope.ts).
	statsAllGens: DatedStats;
	evYieldAllGens: DatedStats;
	// Abilities for every generation, hidden ones included, which the Ability
	// filter, the Quirks and the detail page's Abilities panel all read:
	// `abilities` exists only on an Active Gen row.
	abilitiesAllGens: DatedAbilities;
	// Deduped move names learned via level-up (across MOVE_VERSION_GROUPS) —
	// powers the Quirks filter's Thief/Trick/Covet toggles without a
	// per-Pokemon detail fetch, since the underlying move data is already
	// part of the same RawPokemon response abilities/stats come from.
	levelUpMoveNames: string[];
	// Wild-encounter held items (see RawPokemon.held_items) — empty for most
	// species, which is a real fact (nothing to hold), not missing data. Kept
	// unfiltered by Active Gen here (every supported game's rarity, tagged
	// with its generation) — the raw form both PokedexTableRow and
	// PokedexEntry (via inheritance, not redeclared there) need, since the
	// UI-layer Active Gen scoping happens at display time via
	// utils/activeGenScope.ts's scopeToActiveGen, not at normalize time.
	// Each distinct (rarity %, generation) pair is its own entry — almost
	// always one per item (a drop % rarely differs across a generation's own
	// games), a list for the rare case it does; see normalizeHeldItemDetails.
	heldItemsAllGens: { name: string; rarities: { value: number; generationId: number }[] }[];
	// Wild-encounter location areas, from the static ENCOUNTER_LOCATIONS table
	// (constants.ts) — not a per-row fetch, see scripts/generate-encounters.ts.
	// `region` is PokeAPI's own Location.region field (null only for the
	// handful of PokeAPI locations that carry no region at all), NOT guessed
	// from the location name's own "kanto-"/"hoenn-" prefix — PokeAPI only
	// adds that prefix when disambiguation is actually needed, so an
	// unambiguous Hoenn place like "mirage-tower-area" has no prefix at all
	// and would silently fall out of a prefix-guessing grouping. Empty for a
	// Pokemon never found in the wild (starter, evolve-only, legendary/
	// mythical, gift) AND for any regional-form row (v1 scope gap, documented
	// in the generator script). Kept unfiltered by Active Gen here, same
	// reasoning/shape as heldItemsAllGens above — scoped by
	// utils/activeGenScope.ts's scopeToActiveGen at display time.
	// `method` is non-null when this "location" isn't a wild encounter at all
	// but an NPC hand-off — "trade" (Jynx: trade a Poliwhirl in Cerulean
	// City, `tradeFor` names the species being traded away), "gift" (a
	// starter or other story gift — PokeAPI has no separate "starter" method,
	// so the two are indistinguishable from this data alone), or "egg" (an
	// NPC hands over an egg, not the Pokemon itself). See
	// scripts/generate-encounters.ts's acquisitionFromEncounterDetails.
	encounterLocationsAllGens: {
		name: string;
		generationId: number;
		region: string | null;
		method: "trade" | "gift" | "egg" | null;
		tradeFor: string | null;
	}[];
	height: number;
	weight: number;
	catchRate: number;
	hatchCounter: number;
	rarity: PokemonRarity;
	// Traits filter fields — cheap booleans derived from data already fetched
	// at table-load time (species/pokemon), no extra fetch. Fossil and held-
	// item aren't duplicated here: fossil checks FOSSIL_IDS.has(dexNumber)
	// directly (curated list, same as before), held-item checks the Active Gen
	// row's `heldItems` — see QUIRKS/TRAITS in utils/quirksAndTraits.ts.
	isBaby: boolean;
	canMegaEvolve: boolean;
	canGigantamax: boolean;
	// Total evolution stages in this species' WHOLE family (same value for
	// every member, including every regional-form sibling) — see TRAITS' (utils/quirksAndTraits.ts)
	// no-evolution/one-evolution/two-plus-evolutions options,
	// normalize.ts's evolutionFamilyDepth. 0 for a species with no evolution
	// at all (Tauros) or when the family's evolution-chain fetch failed
	// (non-fatal fallback, same as elsewhere in this repo).
	evolutionStages: number;
	// Per-species (not whole-family, unlike evolutionStages above) — true iff
	// nothing evolves FROM this species. See IS_FINAL_EVOLUTION_STAGE in
	// constants.ts and TRAITS' "Last Stage" option (utils/quirksAndTraits.ts). false (not true) when the
	// family's evolution-chain fetch failed, same non-fatal-fallback shape as
	// evolutionStages' 0 — a failed fetch should never silently include a row
	// in a filter result.
	isFinalStage: boolean;
	// The id of this species' PokeAPI evolution chain (the number at the end of
	// species.evolution_chain.url), read from the species response the row is
	// built from, so no extra fetch. Every member of one evolution line shares
	// it, regional forms included (Alolan Raichu has Pikachu's): Family search
	// (CONTEXT.md) groups rows by it. Species-wide, so a form whose own line
	// differs still carries its species' chain (plain Farfetch'd shares
	// Sirfetch'd's). null only when the URL carries no id.
	evolutionChainId: number | null;
}

// Full record shown in the detail screen. Its large images only: the sprite is
// asked for by id (PokedexRepository.getSprite), as a row's is.
export interface PokedexEntry extends PokedexTableRow {
	artworkDataUri: string | null;
	shinyDataUri: string | null;
	shinyArtworkDataUri: string | null;
	// Keyed by FLAVOR_TEXT_TABS' `key` (e.g. "leafgreen", "ruby-sapphire") —
	// only present for tabs this species actually has a matching version for.
	flavorTexts: Record<string, string>;
	eggGroups: string[];
	genderRate: number;
	moves: MoveEntry[];
	evolutionChain: EvolutionNode | null;
	// Mega Evolution varieties this species has, if any (empty for the ~95%
	// of species that don't) — cheap to derive from species.varieties at
	// the Entry load's core (entryCore), no extra fetch. Selecting one fetches the
	// full MegaFormDetail (see PokedexRepository.getMegaForm) only when the
	// user actually picks that tab, as ability and held-item descriptions load
	// on hover (a cached generation has it stored: storeVarietyForms).
	megaForms: MegaFormSummary[];
	// Gigantamax varieties this species has, if any — same lazy-fetch shape
	// as megaForms (see PokedexRepository.getGigantamaxForm), but the detail
	// itself is just PortraitImageSource: Gigantamax changes no stats, types,
	// or abilities (verified live comparing Gengar vs. gengar-gmax), only
	// the sprite/artwork, unlike Mega.
	gigantamaxForms: GigantamaxFormSummary[];
}

// key is the raw PokeAPI variety name (e.g. "charizard-mega-x") — used both
// as the display-agnostic identity for caching/lookup and as the literal
// fetch target (GET /pokemon/{key}). label is the short human tab text
// derived from it ("Mega X").
export interface MegaFormSummary {
	key: string;
	label: string;
}

// One regional form a species has (CONTEXT.md "Regional form"), as
// deriveRegionalForms reads it from the species' varieties: `id` is its
// numeric PokeAPI id and its one cache key (pokemon/{id}.json), `key` the
// variety name (its pokemon-form text), `baseId` its base Pokémon's dex id,
// and `generationId` its OWN generation (REGIONAL_FORMS), which can differ
// from its base's dex range (Alolan Rattata: base 19, generation 7). Which of
// the two generations an operation uses is that operation's rule.
export interface RegionalForm {
	key: string;
	id: number;
	baseId: number;
	generationId: number;
}

// Same shape as MegaFormSummary — key is the raw PokeAPI variety name (e.g.
// "toxtricity-amped-gmax"), label is always "Gigantamax" (no split-form
// case like Mega X/Y exists for Gigantamax).
export interface GigantamaxFormSummary {
	key: string;
	label: string;
}

// The four images a portrait is chosen from, named so utils/portrait.ts's
// resolvePortrait can treat an entry and a Mega/Gigantamax form alike.
// MegaFormDetail carries all four; DetailScreen.svelte adds the sprite it asked
// for to a PokedexEntry, which carries the other three.
export interface PortraitImageSource {
	spriteDataUri: string | null;
	artworkDataUri: string | null;
	shinyDataUri: string | null;
	shinyArtworkDataUri: string | null;
}

// A Gigantamax form's own images, fetched from its /pokemon/{key} response
// (see PokedexRepository.getGigantamaxForm) — unlike MegaFormDetail, there's
// nothing else to carry: no stat/type/ability change, so this is exactly
// PortraitImageSource with no extra fields.
export type GigantamaxFormDetail = PortraitImageSource;

// Everything that visibly differs on a Mega form vs its base species —
// deliberately NOT extending PokedexEntry: a Mega form has no breeding data,
// no wild held items, no independent movepool/evolution/flavor text of its
// own (it's a battle-only transform of the base species, not a distinct
// dex entry), so there's nothing to inherit. Its four images are a
// PortraitImageSource, so DetailScreen's portrait/
// shiny-toggle derivation (resolvePortrait) can treat either shape
// interchangeably.
export interface MegaFormDetail extends PortraitImageSource {
	// `abilities`, `types` and `stats` exist only once scopeMegaForm has
	// applied the Active Gen.
	abilitiesAllGens: DatedAbilities;
	typesAllGens: DatedTypes;
	statsAllGens: DatedStats;
}

// The saved settings are two halves, saved two ways (CONTEXT.md "View
// settings"). A new field goes in one of them, never on PluginSettings itself.
export type PluginSettings = ViewSettings & LocalPreferenceValues;

// The settings tab's half. Saved by PokedexPlugin.saveSettings, which hands
// each open view a copy (PokedexView.refresh); the app, the view and the
// settings tab's control keys see only this half. The six flat font keys
// (fontHeading, fontHeadingCustom, …) are the shared @lhak/style font-role
// settings.
export interface ViewSettings extends FontRoleSettings {
	enabledGenerations: number[];
	spriteStyle: "official-artwork" | "home" | "sprite";
	gridDensity: "compact" | "comfortable";
	defaultSortColumn: "id" | "name";
	useTypeIcons: boolean;
	// The move table's Category column: icons instead of text pills, whatever
	// useTypeIcons says.
	useCategoryIcons: boolean;
	// Which generation's data to show, independent of enabledGenerations (which
	// only controls which dex rows are fetched/visible at all). What shows when
	// that generation has nothing of its own depends on the data: CONTEXT.md
	// "Active Gen scoping" (the Active Gen row's fields) and "Generation
	// fallback" (move and flavor tabs).
	activeGen: number;
	// Makes every plugin transition instant (#26). styles.src.css does the same
	// for the OS's prefers-reduced-motion (stricter than the kit, which keeps
	// colour fades there), so this is for someone who wants it in Pokedex only.
	reduceMotion: boolean;
	// Where a new Team note is created (CONTEXT.md "Team"), as the user typed
	// it; utils/teamNote.ts's teamFolderPath reads it as a vault path. Created
	// on first use. A team note is read from any folder.
	teamFolder: string;
}

// The preferences the browse and detail screens change in place. Saved
// through PokedexPlugin.preferences (utils/localPreferences.ts, ADR-0012),
// never saveSettings, and read only from that holder's subscription: a
// settings copy never carries them in its type, so reading one off it fails
// typecheck.
export interface LocalPreferenceValues {
	// Table-row ids (PokedexTableRow.id, not dexNumber — a regional form's
	// own row can be favorited independent of its base species) a user has
	// starred.
	favoritePokemonIds: number[];
	// Field keys (src/utils/fields.ts) the user has chosen to show. Was
	// `visibleColumns` before #22; hydrateSettings migrates the old key.
	visibleFields: string[];
	// Card view's own selection: the Tile Fields (TILE_FIELD_KEYS) its tile
	// draws (ADR-0020). Seeded from visibleFields for an older data.json.
	cardFields: string[];
	// The browse layout (table or Card view) each pane-width class last chose
	// (#27, utils/browseLayout.ts).
	layoutByWidthClass: LayoutByWidthClass;
	// Card view's tile size each pane-width class last chose (utils/cardView.ts,
	// CONTEXT.md "Card size").
	cardSizeByWidthClass: CardSizeByWidthClass;
}
