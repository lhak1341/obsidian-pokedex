import type { TypeChartEra } from "./typeChart";
import type { DatedTypes, EvolutionNode, GigantamaxFormSummary, MegaFormDetail, MegaFormSummary, MoveDetail, PokedexEntry, PokedexTableRow, PortraitImageSource } from "./types";

// The Data pack's parts (CONTEXT.md "Data pack"), as `bun run build:pack`
// writes them to src/data/pack/: one file each, one JSON record per line.
// The plugin doesn't read the pack yet.

// Every field of a table row but its capture places, which are the
// encounters part.
export type PackRow = Omit<PokedexTableRow, "encounterLocationsAllGens">;

// One capture place as a table row holds it.
export type CapturePlace = PokedexTableRow["encounterLocationsAllGens"][number];
type HandOver = NonNullable<CapturePlace["method"]>;

// A place's name alone is a wild encounter; with a method, how it is handed over.
export type PackPlace = string | [place: string, method: HandOver] | [place: string, method: HandOver, tradeFor: string];

// One Pokémon's places in one generation and region (null where PokeAPI's
// location has no region).
export type PackEncounters = [pokemonName: string, generationId: number, region: string | null, places: PackPlace[]];

// A move by itself is learned at level 0: PokeAPI's level for every method but
// level-up, and for a move learned on evolving.
export type PackMove = string | [level: number, move: string];

// One Pokémon's moves in one version group, by learn method: level-up by
// level, the others by name.
export type PackLearnset = [pokemonName: string, versionGroup: string, moves: Record<string, PackMove[]>];

// A Pokémon's Pokédex text by flavor text tab (FLAVOR_TEXT_TABS_BY_GEN). A
// regional form's holds its own text where PokeAPI has it, else its species'.
export type PackFlavorTexts = [pokemonName: string, texts: Record<string, string>];

// An EvolutionNode without its empty fields: a missing one is null, or false
// for the two weather and device conditions and needsMultiplayer, or [] for
// allowedNatures and children.
export type PackChainNode = Pick<EvolutionNode, "id" | "dexNumber" | "name"> &
	Partial<Omit<EvolutionNode, "id" | "dexNumber" | "name" | "varietyName" | "children">> & { children?: PackChainNode[] };

// One evolution chain as a detail screen shows it, once, with the ids of the
// rows that show it. The third entry is there only for a chain with members
// that have no row (Lycanroc Midnight): their types, by id.
export type PackChain =
	| [usedBy: number[], chain: PackChainNode]
	| [usedBy: number[], chain: PackChainNode, rowlessTypes: Record<string, DatedTypes>];

// The id is the variety's PokeAPI id, which its image URLs follow from; the
// key names its stored images.
export type PackMegaForm = MegaFormSummary & { id: number } & Omit<MegaFormDetail, keyof PortraitImageSource>;
export type PackGigantamaxForm = GigantamaxFormSummary & { id: number };

// What a detail screen shows of a Pokémon's forms and breeding past its row.
export interface PackForms extends Pick<PokedexEntry, "eggGroups" | "genderRate"> {
	pokemonName: string;
	megaForms: PackMegaForm[];
	gigantamaxForms: PackGigantamaxForm[];
}

interface PackNamed {
	// The PokeAPI name, and the English one.
	name: string;
	label: string;
}

export interface PackMoveDetail extends PackNamed, MoveDetail {
	// The names past games printed for it, where they differ.
	oldNames?: string[];
}

export interface PackAbility extends PackNamed {
	// null where PokeAPI has no English effect.
	description: string | null;
}

// An item a Pokémon holds in the wild or a Team member can hold.
export interface PackItem extends PackNamed {
	// What a wild held item's popover shows; null where PokeAPI has no English
	// effect.
	description: string | null;
	// Only for an item a Team member can hold: the generation it first exists
	// in, its PokeAPI category, and the effect the Team screen shows. That is
	// never empty, so it differs from the description where PokeAPI has none.
	holdable?: { generation: number; category: string; effect: string };
}

// Each part and what one line of its file holds.
export interface PackParts {
	rows: PackRow[];
	encounters: PackEncounters[];
	learnsets: PackLearnset[];
	flavorTexts: PackFlavorTexts[];
	chains: PackChain[];
	forms: PackForms[];
	moves: PackMoveDetail[];
	abilities: PackAbility[];
	items: PackItem[];
	typeChart: TypeChartEra[];
}

const PART_FILES: Record<keyof PackParts, true> = {
	rows: true, encounters: true, learnsets: true, flavorTexts: true, chains: true,
	forms: true, moves: true, abilities: true, items: true, typeChart: true,
};

// Every part, each `{part}.jsonl` in src/data/pack/. From a Record, so a new
// part without a row above fails typecheck.
export const PACK_PARTS = Object.keys(PART_FILES) as (keyof PackParts)[];

// The images whose URL isn't imageUrl's or itemImageUrl's (imageSet.ts), by
// the path they are stored under (cachePaths.ts); null is an image PokeAPI
// doesn't have. A HOME render PokeAPI lacks is listed with its artwork's URL,
// which stands in for it.
export type ImageExceptions = Record<string, string | null>;

// pack.json: which data the parts were built from, and by which code.
export interface PackInfo {
	// The commit of PokeAPI/api-data, and the day it was made (YYYY-MM-DD).
	commit: string;
	date: string;
	imageExceptions: ImageExceptions;
	// scripts/pack-fingerprint.ts, checked by `bun run check`.
	fingerprint: string;
}
