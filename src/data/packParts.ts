import type { PokedexTableRow } from "./types";

// The Data pack's parts (CONTEXT.md "Data pack"), as `bun run build:pack`
// writes them to src/data/pack/: one file each, one JSON record per line.
// Types only: the plugin doesn't read the pack yet.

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

export interface PackParts {
	rows: PackRow[];
	encounters: PackEncounters[];
}

// pack.json: which data the parts were built from, and by which code.
export interface PackInfo {
	// The commit of PokeAPI/api-data, and the day it was made (YYYY-MM-DD).
	commit: string;
	date: string;
	// scripts/pack-fingerprint.ts, checked by `bun run check`.
	fingerprint: string;
}
