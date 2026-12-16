import { closestName } from "../utils/typoMatch";
import { itemKey } from "./holdableItems";
import movesData from "./moveNames.json";

// Every move a Team member's hand-written move can name (CONTEXT.md "Team
// member"), by its PokeAPI name, from scripts/generate-move-names.ts (which
// says which moves, and where the old names come from). Committed rather than
// fetched, so a hand-written move is matched, and shown by its English name,
// offline. generationTables.test.ts checks its shape and keys.

// name -> [its English name, then any old names a past game printed].
export type MoveNameTable = Record<string, [label: string, ...oldNames: string[]]>;

// JSON imports type tuples as string[]; generationTables.test.ts checks the
// shape.
export const MOVE_NAMES: Readonly<MoveNameTable> = movesData as unknown as MoveNameTable;

export interface MoveName {
	// The PokeAPI move name: what details, learnsets and the pickers use.
	name: string;
	// The English name, as every chip, title and warning shows it.
	label: string;
}

// A move by its PokeAPI name, or null for one not in the table.
export function moveName(name: string): MoveName | null {
	const entry = Object.prototype.hasOwnProperty.call(MOVE_NAMES, name) ? MOVE_NAMES[name] : undefined;
	if (!entry) return null;
	return { name, label: entry[0] };
}

let byKey: Map<string, string> | null = null;

// A move as a note may write it: its PokeAPI name, or any spelling whose
// letters and digits equal its PokeAPI name's, English name's or an old
// name's ("Vise Grip" is `vice-grip`, "Hi Jump Kick" `high-jump-kick`,
// "SolarBeam" `solar-beam`). The same key as the held items'
// (findHoldableItem). null for one the table doesn't know: misspelt, a
// Z-move copy or shadow move, or newer than the table.
export function findMove(written: string): MoveName | null {
	const exact = moveName(written);
	if (exact) return exact;
	byKey ??= new Map(
		Object.entries(MOVE_NAMES).flatMap(([name, written]) => [name, ...written].map((text): [string, string] => [itemKey(text), name])),
	);
	const name = byKey.get(itemKey(written));
	return name === undefined ? null : moveName(name);
}

// What two spellings of one move are compared by: the matched PokeAPI name,
// else the move as given (a slug the table doesn't know, compared as written).
export function moveKey(written: string): string {
	return findMove(written)?.name ?? written;
}

let suggestible: [text: string, name: string][] | null = null;


// The move a misspelt one most likely meant ("Did you mean Thunderbolt?"):
// the closest PokeAPI or English name in the whole table, by the members'
// rule (closestName), so it needs no learnset and works offline. None for a
// name under five letters and digits: the allowance gives such a name no
// typo, but a completion is still 0 typos away ("thun" is inside Thunder).
export function closestMove(written: string): MoveName | null {
	if (itemKey(written).length < 5) return null;
	suggestible ??= Object.entries(MOVE_NAMES).flatMap(([name, [label]]): [string, string][] => [
		[name, name],
		[label.toLowerCase(), name],
	]);
	const name = closestName(written, suggestible);
	return name === null ? null : moveName(name);
}
