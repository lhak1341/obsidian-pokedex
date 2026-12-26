import { bundledPack } from "./bundledPack";
import { type NamedRecord, nameLookup } from "./nameTable";

// Every move a Team member's hand-written move can name (CONTEXT.md "Team
// member"), by its PokeAPI name: the Data pack's moves
// (scripts/named-records.ts says which, and where the old names come from), so
// one is matched, and shown by its English name, offline.
// generationTables.test.ts checks their names and keys.

export type MoveName = NamedRecord;

const lookup = nameLookup(() => bundledPack.records("moves"));

// A move by its PokeAPI name, or null for one the pack lacks.
export const moveName: (name: string) => MoveName | null = lookup.named;

// A move as a note may write it: its PokeAPI name, or any spelling whose
// letters and digits equal its PokeAPI name's, English name's or an old
// name's ("Vise Grip" is `vice-grip`, "Hi Jump Kick" `high-jump-kick`,
// "SolarBeam" `solar-beam`). The same key as the held items'
// (findHoldableItem). null for one the pack doesn't know: misspelt, a
// Z-move copy or shadow move, or newer than the pack.
export const findMove: (written: string) => MoveName | null = lookup.find;

// What two spellings of one move are compared by: the matched PokeAPI name,
// else the move as given (a slug the pack doesn't know, compared as written).
export function moveKey(written: string): string {
	return findMove(written)?.name ?? written;
}

// The move a misspelt one most likely meant ("Did you mean Thunderbolt?"), by
// the shared rule (NameLookup.closest).
export const closestMove: (written: string) => MoveName | null = lookup.closest;

// A move's name to show, and whether a search finds it (NameLookup.text,
// NameLookup.matches).
export const moveText: (written: string) => string = lookup.text;
export const moveMatches: (name: string, query: string) => boolean = lookup.matches;
