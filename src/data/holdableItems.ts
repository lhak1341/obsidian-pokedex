import itemsData from "./holdableItems.json";

// Every item a Team member can hold (CONTEXT.md "Team member"), by its
// PokeAPI item name, from scripts/generate-holdable-items.ts (which says
// which items, and how each is dated). Committed rather than fetched, so the
// item picker, chip and Info popover work offline. generationTables.test.ts
// checks it against GENERATIONS.

// name -> [the generation it first exists in, its English name, its PokeAPI
// item category, a short effect text].
export type HoldableItemTable = Record<string, [generation: number, label: string, category: string, effect: string]>;

// JSON imports type tuples as (string | number)[]; generationTables.test.ts
// checks the shape.
export const HOLDABLE_ITEMS: Readonly<HoldableItemTable> = itemsData as unknown as HoldableItemTable;

// The first generation with held items: an item on an earlier team's member
// is kept, warned about and ignored, and the item chip is hidden.
export const HELD_ITEMS_FROM_GEN = 2;

// Whether a team of `generation` has held items; false without one.
export function hasHeldItems(generation: number | null): boolean {
	return generation !== null && generation >= HELD_ITEMS_FROM_GEN;
}

export interface HoldableItem {
	// The PokeAPI item name, as a team note stores it.
	name: string;
	generation: number;
	label: string;
	category: string;
	effect: string;
}

const entryOf = (name: string, [generation, label, category, effect]: HoldableItemTable[string]): HoldableItem => ({
	name,
	generation,
	label,
	category,
	effect,
});

// An item by its PokeAPI name, or null for one not in the table (misspelt,
// not holdable, or newer than the table).
export function holdableItem(name: string): HoldableItem | null {
	const entry = Object.prototype.hasOwnProperty.call(HOLDABLE_ITEMS, name) ? HOLDABLE_ITEMS[name] : undefined;
	return entry ? entryOf(name, entry) : null;
}

// Letters and digits only, lower-cased: "King’s Rock", "kings-rock" and
// "Kings Rock" are one key. No two items share one (generationTables.test.ts).
export const itemKey = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

let byKey: Map<string, string> | null = null;

// An item as a note may write it: its PokeAPI name, or its name as the game
// prints it, which for 32 items isn't the PokeAPI name read as a slug
// ("Normalium Z" is `normalium-z--held`, "Leek" is `stick`). null for one
// the table doesn't know.
export function findHoldableItem(written: string): HoldableItem | null {
	const exact = holdableItem(written);
	if (exact) return exact;
	byKey ??= new Map(Object.entries(HOLDABLE_ITEMS).flatMap(([name, [, label]]) => [[itemKey(label), name], [itemKey(name), name]]));
	const name = byKey.get(itemKey(written));
	return name === undefined ? null : holdableItem(name);
}

// Every item that exists in `generation`, by English name; none before Gen 2.
export function holdableItemsIn(generation: number): HoldableItem[] {
	if (!hasHeldItems(generation)) return [];
	return Object.entries(HOLDABLE_ITEMS)
		.filter(([, [first]]) => first <= generation)
		.map(([name, entry]) => entryOf(name, entry))
		.sort((a, b) => a.label.localeCompare(b.label));
}
