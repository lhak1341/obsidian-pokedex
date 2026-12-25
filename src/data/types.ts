import type { FontRoleSettings } from "@lhak/style/obsidian-helpers/font-roles";
import type { LayoutByWidthClass } from "../utils/browseLayout";
import type { CardSizeByWidthClass } from "../utils/cardView";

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
	// normalizeEvolutionChain's context, scripts/normalize.ts). In the Data
	// pack it is always the form's own: the builder has run
	// resolveEvolutionVarietyIds over the chain.
	id: number;
	// Only on a chain straight out of normalizeEvolutionChain: the variety
	// ("rattata-alola") whose pokemon id the raw chain didn't give, so `id`
	// is still the species' default id. resolveEvolutionVarietyIds removes it.
	varietyName?: string;
	// Same split as PokedexTableRow: the National Dex number ("No. 038"),
	// identical for every variety of a species — id above is what's actually
	// clicked/keyed-by, dexNumber is what's displayed. See
	// buildEvolutionNode in scripts/normalize.ts.
	dexNumber: number;
	name: string;
	// Human label for a regional-form node ("Alolan"), or, once
	// resolveEvolutionVarietyIds has run, the variety suffix that tells
	// siblings of one species apart ("midnight" Lycanroc), or else the label its
	// row has ("Small" Pumpkaboo, scripts/alternate-forms.ts); else null.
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
	// see RawEvolutionChainLink.evolution_details (scripts/pokeapi-types.ts)
	// for what each means.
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
	// The hover tooltip on the move name: the English text of the first game in
	// MOVE_DESCRIPTION_VERSION_GROUPS that has one, null when none does (rare;
	// a PokeAPI gap).
	description: string | null;
}

// One Chain member (CONTEXT.md), as an entry carries it for each id in its
// evolution chain. Its card asks for the sprite by the same id (Sprite.svelte).
export interface ChainMember {
	// `types` exists only once scopeChainMembers has applied the Active Gen.
	typesAllGens: DatedTypes;
}

export interface EvYieldEntry {
	stat: keyof StatBlock;
	amount: number;
}

export type PokemonRarity = "normal" | "legendary" | "mythical";

// One row of the browse table: what the table, search and filters read, whole
// from the Data pack's rows part. Abilities are names only; their descriptions
// are in a part of their own.
export interface PokedexTableRow {
	// PokeAPI's own numeric pokemon id — the images' key and the sort
	// tiebreaker within a shared dexNumber, NOT what's shown as "No. XXX" or
	// what row-visibility/search-by-number/range filtering key off (see
	// dexNumber below). A regional or alternate form's row's id is its own variety pseudo-id
	// (e.g. 10091 for rattata-alola), never the base species' id.
	id: number;
	// The National Dex number ("No. 019") — identical across a species'
	// default row and every form's row it has, unlike id above. This
	// is what search-by-number, dex-range display, and the Traits filter's
	// FOSSIL_IDS lookup should compare against.
	dexNumber: number;
	name: string;
	// Human label for a regional or alternate form ("Alolan", "Wash"), and for a
	// default form the games name beside one ("Midday" Lycanroc); null for any
	// other default row, so it doesn't tell a default row (id === dexNumber
	// does) — see formatPokemonDisplayName in
	// utils/pokemonDisplay.ts for how this composes with `name` for display.
	formLabel: string | null;
	// PokeAPI's own pokemon.name, the variety slug ("rattata-alola",
	// "deoxys-normal"): unlike `name` above, unique per row. A Team member
	// (CONTEXT.md) is written as this, so a team note finds its rows by it.
	pokemonName: string;
	// Precomputed generation membership for the enabledGenerations
	// row-visibility filter: a default row's is derived from dexNumber
	// falling inside a GENERATIONS range (today's behavior); a regional or
	// alternate form's row's is the form's own (the hand-kept tables), since a form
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
	// powers the Quirks filter's Thief/Trick/Covet toggles without reading a
	// learnset per Pokemon.
	levelUpMoveNames: string[];
	// Wild-encounter held items (see normalizeHeldItemDetails,
	// scripts/normalize.ts) — empty for most
	// species, which is a real fact (nothing to hold), not missing data. Kept
	// unfiltered by Active Gen here (every supported game's rarity, tagged
	// with its generation) — the raw form both PokedexTableRow and
	// PokedexEntry (via inheritance, not redeclared there) need, since the
	// UI-layer Active Gen scoping happens at display time via
	// utils/activeGenScope.ts's scopeToActiveGen, not when the pack is built.
	// Each distinct (rarity %, generation) pair is its own entry — almost
	// always one per item (a drop % rarely differs across a generation's own
	// games), a list for the rare case it does.
	heldItemsAllGens: { name: string; rarities: { value: number; generationId: number }[] }[];
	// Wild-encounter location areas, from the Data pack's encounters part
	// (scripts/capture-places.ts), put in by the repository (capturePlacesOf).
	// `region` is PokeAPI's own Location.region field (null only for the
	// handful of PokeAPI locations that carry no region at all), NOT guessed
	// from the location name's own "kanto-"/"hoenn-" prefix — PokeAPI only
	// adds that prefix when disambiguation is actually needed, so an
	// unambiguous Hoenn place like "mirage-tower-area" has no prefix at all
	// and would silently fall out of a prefix-guessing grouping. Empty for a
	// Pokemon never found in the wild (starter, evolve-only, legendary/
	// mythical, gift) AND for any form's row (the builder reads base
	// Pokémon's only). Kept unfiltered by Active Gen here, same
	// reasoning/shape as heldItemsAllGens above — scoped by
	// utils/activeGenScope.ts's scopeToActiveGen at display time.
	// `method` is non-null when this "location" isn't a wild encounter at all
	// but an NPC hand-off — "trade" (Jynx: trade a Poliwhirl in Cerulean
	// City, `tradeFor` names the species being traded away), "gift" (a
	// starter or other story gift — PokeAPI has no separate "starter" method,
	// so the two are indistinguishable from this data alone), or "egg" (an
	// NPC hands over an egg, not the Pokemon itself). See
	// scripts/capture-places.ts's acquisition.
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
	// Traits filter fields — booleans the pack's builder derives. Fossil and held-
	// item aren't duplicated here: fossil checks FOSSIL_IDS.has(dexNumber)
	// directly (curated list, same as before), held-item checks the Active Gen
	// row's `heldItems` — see QUIRKS/TRAITS in utils/quirksAndTraits.ts.
	isBaby: boolean;
	canMegaEvolve: boolean;
	canGigantamax: boolean;
	// Total evolution stages in the WHOLE family, not those left, counting only
	// the routes this row's own form can take (CONTEXT.md "Evolution stage"):
	// Galarian Farfetch'd has 1, plain Farfetch'd 0. 0 for no evolution at all
	// (Tauros). TRAITS' no-evolution/one-evolution/two-plus-evolutions options.
	evolutionStages: number;
	// The row's own (not whole-family, unlike evolutionStages above): true iff
	// nothing evolves FROM it, for every member of a single-stage family (Tauros)
	// and only the last of a deeper one (Charizard). TRAITS' "Last Stage" option.
	isFinalStage: boolean;
	// The id of this species' PokeAPI evolution chain (the number at the end of
	// species.evolution_chain.url). Every member of one evolution line shares
	// it, regional forms included (Alolan Raichu has Pikachu's): Family search
	// (CONTEXT.md) groups rows by it. Species-wide, so a form whose own line
	// differs still carries its species' chain (plain Farfetch'd shares
	// Sirfetch'd's). null only when the URL carries no id.
	evolutionChainId: number | null;
}

// Full record shown in the detail screen, whole from the Data pack
// (PokedexRepository.getEntry). No image: the large ones are asked for apart
// (getLargeImages), the sprite by id (getSprite), as a row's is.
export interface PokedexEntry extends PokedexTableRow {
	// Keyed by FLAVOR_TEXT_TABS' `key` (e.g. "leafgreen", "ruby-sapphire") —
	// only present for tabs this species actually has a matching version for.
	flavorTexts: Record<string, string>;
	eggGroups: string[];
	genderRate: number;
	moves: MoveEntry[];
	evolutionChain: EvolutionNode;
	// By id, one for every member of evolutionChain.
	chainMembers: Record<number, ChainMember>;
	// The Mega and Gigantamax forms this Pokémon has, if any (empty for most).
	megaForms: MegaForm[];
	gigantamaxForms: GigantamaxForm[];
	// Whether the pack has a browse row for it, its generation on or off. A form
	// without one (CONTEXT.md "Chain member") can't be a favourite or a Team member.
	hasRow: boolean;
}

// key is the raw PokeAPI variety name (e.g. "charizard-mega-x"), which also
// names the form's stored images. label is the short human tab text derived
// from it ("Mega X").
export interface MegaFormSummary {
	key: string;
	label: string;
}

// Everything that visibly differs on a Mega form vs its base species —
// deliberately NOT extending PokedexEntry: a Mega form has no breeding data,
// no wild held items, no independent movepool/evolution/flavor text of its
// own (it's a battle-only transform of the base species, not a distinct
// dex entry), so there's nothing to inherit. Its images are asked for when it
// is selected (PokedexRepository.getFormImages).
export interface MegaForm extends MegaFormSummary {
	// The variety's PokeAPI id, which its image URLs follow from.
	id: number;
	// `abilities`, `types` and `stats` exist only once scopeMegaForm has
	// applied the Active Gen.
	abilitiesAllGens: DatedAbilities;
	typesAllGens: DatedTypes;
	statsAllGens: DatedStats;
}

// Same shape as MegaFormSummary — key is the raw PokeAPI variety name (e.g.
// "toxtricity-amped-gmax"), label is always "Gigantamax" (no split-form
// case like Mega X/Y exists for Gigantamax).
export interface GigantamaxFormSummary {
	key: string;
	label: string;
}

// A Gigantamax form changes only the portrait: no stats, types or abilities
// (verified live comparing Gengar vs. gengar-gmax), unlike a Mega form.
export interface GigantamaxForm extends GigantamaxFormSummary {
	id: number;
}

// The four images a portrait is chosen from, named so utils/portrait.ts's
// resolvePortrait can treat an entry and a Mega/Gigantamax form alike. A form's
// arrive together (PokedexRepository.getFormImages); DetailScreen.svelte puts
// an entry's sprite beside its other three (getLargeImages).
export interface PortraitImageSource {
	spriteDataUri: string | null;
	artworkDataUri: string | null;
	shinyDataUri: string | null;
	shinyArtworkDataUri: string | null;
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
	// only controls which rows are visible at all). What shows when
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
