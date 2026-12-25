import { type HoldableItem, holdableItemsIn } from "../data/holdableItems";
import { itemKey } from "../data/nameKeys";

// A Team member's held-item picker: every item that exists in the team's
// generation (the holdable items table), grouped, with a search. DOM-free,
// so the whole reading is tested.

export const ITEM_GROUPS = ["Held items", "Type boosters", "Berries", "Species items", "Mega Stones", "Z-Crystals"] as const;
export type ItemGroup = (typeof ITEM_GROUPS)[number];

// The picker's group for each PokeAPI item category the table holds
// (scripts/held-items.ts's KEPT_CATEGORIES). itemPicker.test.ts
// fails when the table holds a category this doesn't place.
export const ITEM_GROUP_OF_CATEGORY: Readonly<Record<string, ItemGroup>> = {
	"held-items": "Held items",
	"bad-held-items": "Held items",
	choice: "Held items",
	training: "Held items",
	"effort-training": "Held items",
	"type-enhancement": "Type boosters",
	jewels: "Type boosters",
	"baking-only": "Berries",
	"effort-drop": "Berries",
	"in-a-pinch": "Berries",
	medicine: "Berries",
	other: "Berries",
	"picky-healing": "Berries",
	"type-protection": "Berries",
	"species-specific": "Species items",
	// The hand-kept items outside the kept categories: the Primal and Origin
	// Forme items (plot-advancement, gameplay) and Berry Juice (healing).
	"plot-advancement": "Species items",
	gameplay: "Species items",
	healing: "Held items",
	plates: "Species items",
	memories: "Species items",
	"mega-stones": "Mega Stones",
	"z-crystals": "Z-Crystals",
};

export interface ItemPickerView {
	// In ITEM_GROUPS order, each by English name; a group with no item left
	// out.
	groups: { label: ItemGroup; items: HoldableItem[] }[];
}

export function resolveItemPicker(generation: number, query: string): ItemPickerView {
	// "Choice Scarf", "choice-scarf" and "choicescarf" all match.
	const q = itemKey(query);
	const items = holdableItemsIn(generation).filter((item) => q === "" || itemKey(item.label).includes(q) || itemKey(item.name).includes(q));
	// An item whose category has no group shows in none: itemPicker.test.ts
	// fails on it.
	const groups = ITEM_GROUPS.map((label) => ({ label, items: items.filter((item) => ITEM_GROUP_OF_CATEGORY[item.category] === label) }));
	return { groups: groups.filter((g) => g.items.length > 0) };
}
