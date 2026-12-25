import movesData from "./moveNames.json";
import { type NamedRecord, nameLookup, type NameTable } from "./nameTable";

// Every move a Team member's hand-written move can name (CONTEXT.md "Team
// member"), by its PokeAPI name, from scripts/generate-move-ability-names.ts
// (scripts/named-records.ts says which moves, and where the old names come from). Committed rather than
// fetched, so a hand-written move is matched, and shown by its English name,
// offline. generationTables.test.ts checks its shape and keys.

// name -> [its English name, then any old names a past game printed].
export type MoveNameTable = NameTable;

// JSON imports type tuples as string[]; generationTables.test.ts checks the
// shape.
export const MOVE_NAMES: Readonly<MoveNameTable> = movesData as unknown as MoveNameTable;

export type MoveName = NamedRecord;

const lookup = nameLookup(MOVE_NAMES);

// A move by its PokeAPI name, or null for one not in the table.
export const moveName: (name: string) => MoveName | null = lookup.named;

// A move as a note may write it: its PokeAPI name, or any spelling whose
// letters and digits equal its PokeAPI name's, English name's or an old
// name's ("Vise Grip" is `vice-grip`, "Hi Jump Kick" `high-jump-kick`,
// "SolarBeam" `solar-beam`). The same key as the held items'
// (findHoldableItem). null for one the table doesn't know: misspelt, a
// Z-move copy or shadow move, or newer than the table.
export const findMove: (written: string) => MoveName | null = lookup.find;

// What two spellings of one move are compared by: the matched PokeAPI name,
// else the move as given (a slug the table doesn't know, compared as written).
export function moveKey(written: string): string {
	return findMove(written)?.name ?? written;
}

// The move a misspelt one most likely meant ("Did you mean Thunderbolt?"), by
// the shared rule (NameLookup.closest).
export const closestMove: (written: string) => MoveName | null = lookup.closest;
