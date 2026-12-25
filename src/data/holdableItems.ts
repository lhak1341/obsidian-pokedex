import { bundledPack } from "./bundledPack";
import { HELD_ITEMS_FROM_GEN } from "./constants";
import { itemKey } from "./nameKeys";

// Every item a Team member can hold (CONTEXT.md "Team member"), by its
// PokeAPI item name: the Data pack's items with a `holdable` part
// (scripts/held-items.ts says which, and how each is dated), so the item
// picker, chip and Info popover work offline. generationTables.test.ts checks
// them against GENERATIONS.

// The shape of holdableItems.json, which scripts/generate-holdable-items.ts
// writes and no plugin code reads; both go with #106.
// name -> [the generation it first exists in, its English name, its PokeAPI
// item category, a short effect text].
export type HoldableItemTable = Record<string, [generation: number, label: string, category: string, effect: string]>;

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

let byName: ReadonlyMap<string, HoldableItem> | null = null;

// Every holdable item by its PokeAPI name.
export function holdableItems(): ReadonlyMap<string, HoldableItem> {
	byName ??= new Map(
		bundledPack.records("items").flatMap(({ name, label, holdable }): [string, HoldableItem][] => (holdable ? [[name, { name, label, ...holdable }]] : [])),
	);
	return byName;
}

// An item by its PokeAPI name, or null for one that isn't there (misspelt, not
// holdable, or newer than the pack).
export function holdableItem(name: string): HoldableItem | null {
	return holdableItems().get(name) ?? null;
}

let byKey: ReadonlyMap<string, HoldableItem> | null = null;

// An item as a note may write it: its PokeAPI name, or its name as the game
// prints it, which for 32 items isn't the PokeAPI name read as a slug
// ("Normalium Z" is `normalium-z--held`, "Leek" is `stick`). null for one
// the pack doesn't know.
export function findHoldableItem(written: string): HoldableItem | null {
	const exact = holdableItem(written);
	if (exact) return exact;
	byKey ??= new Map([...holdableItems().values()].flatMap((item) => [[itemKey(item.label), item], [itemKey(item.name), item]]));
	return byKey.get(itemKey(written)) ?? null;
}

// Every item that exists in `generation`, by English name; none before Gen 2.
export function holdableItemsIn(generation: number): HoldableItem[] {
	if (!hasHeldItems(generation)) return [];
	return [...holdableItems().values()].filter((item) => item.generation <= generation).sort((a, b) => a.label.localeCompare(b.label));
}
