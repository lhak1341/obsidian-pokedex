// Every item a Team member can be given to hold, from PokeAPI's item records,
// with the generation it first exists in and a short effect text. Shared by
// the Data pack's builder (pack-builder.ts) and the older
// generate-holdable-items.ts, whose table the plugin still reads.
//
// Which items (#55, re-probed 2026-12-15):
// - By PokeAPI item category, from an allow-list. PokeAPI's `holdable`
//   attribute can't serve: it stops at Gen IV, has no berries and does list
//   Poké Balls and Potions.
// - Every category in the "berries" pocket must be listed as kept or left
//   out below, so a category PokeAPI adds fails the run rather than being
//   silently dropped or kept. One berry category is named "medicine", like a
//   pocket: categories are matched by name only.
// - Z-Crystals sit in the "key" pocket, each twice: the `*-z--held` copy is
//   category z-crystals and the `*-z--bag` copy category "unused", so only
//   the held copies come in (checked below).
//
// First generation: the earliest `game_indices[].generation`. The Legends:
// Z-A Mega Stones have none, so an item without game indices takes the
// generation of the games its English flavor text names, from the hand-kept
// ITEM_ONLY_VERSION_GROUPS; any other item without one fails the run. Gen II
// item names PokeAPI merged into their Gen III successors (Gold Berry into
// Sitrus Berry, inferred in #55) date the successor from Gen 2. Nothing is
// dated before Gen 2, the first with held items: Exp. Share's Gen 1 index is
// its key-item self.
//
// PokeAPI can list one name under two ids (roseli-berry is 723 and a bare
// 2279 with no game indices or text): one item per name, the copy with game
// indices kept.
//
// Effect: the English `short_effect`, else the newest English flavor text
// (Gen IX and Z-A items have no effect entries).

import { GENERATIONS, HELD_ITEMS_FROM_GEN, VERSION_GROUP_RELEASE_ORDER } from "../src/data/constants";
import type { HoldableItemTable } from "../src/data/holdableItems";
import { englishShortEffect } from "../src/data/normalize";
import type { NamedApiResource, RawItem } from "../src/data/types";
import { englishName, type RawName } from "./named-records";

export interface RawItemCategory {
	name: string;
	pocket: NamedApiResource;
	items: NamedApiResource[];
}

export interface RawHeldItem extends RawName, Pick<RawItem, "effect_entries"> {
	category: NamedApiResource;
	flavor_text_entries: { text: string; language: NamedApiResource; version_group: NamedApiResource }[];
	game_indices: { generation: NamedApiResource }[];
}

// The categories whose items a Pokémon holds for an effect in battle or in
// the game. #55 named held-items, choice, plates, species-specific,
// type-enhancement, jewels, mega-stones, memories, z-crystals and the berries;
// bad-held-items (Flame Orb, Toxic Orb, Iron Ball), training (Lucky Egg,
// Everstone) and effort-training (Macho Brace, the Power items) are held
// items too, and joined here.
const KEPT_CATEGORIES: ReadonlySet<string> = new Set([
	"held-items", "bad-held-items", "choice", "plates", "species-specific", "type-enhancement",
	"jewels", "mega-stones", "memories", "z-crystals", "training", "effort-training",
	// The berries pocket's categories, but catching-bonus.
	"baking-only", "effort-drop", "in-a-pinch", "medicine", "other", "picky-healing", "type-protection",
]);
// The berries pocket's categories left out: Let's Go's catching berries,
// which are never held.
const LEFT_OUT_BERRY_CATEGORIES: ReadonlySet<string> = new Set(["catching-bonus"]);

// Held items outside the kept categories, each with the generation it was
// first held in, kept by hand: their categories are mostly key items or
// medicine, and their game indices date the key item (Red Orb from Emerald).
// From knowledge of the games, not checked against game data (inferred):
// Red and Blue Orb trigger Primal Reversion from Omega Ruby/Alpha Sapphire;
// the Origin Forme items, Legends: Arceus key items, are held from
// Scarlet/Violet; Berry Juice is held from Gold/Silver.
export const HAND_KEPT_ITEMS: Readonly<Record<string, number>> = {
	"red-orb": 6,
	"blue-orb": 6,
	"adamant-crystal": 9,
	"lustrous-globe": 9,
	"griseous-core": 9,
	"berry-juice": 2,
};

// The generation of a version group that dates only an item without game
// indices (the Legends: Z-A Mega Stones), kept by hand.
const ITEM_ONLY_VERSION_GROUPS: Readonly<Record<string, number>> = { "legends-za": 9, "mega-dimension": 9 };

const ROMAN: Readonly<Record<string, number>> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };

function generationOf(resource: NamedApiResource): number {
	const id = ROMAN[resource.name.replace(/^generation-/, "")];
	if (id === undefined) throw new Error(`unknown generation ${resource.name}`);
	return id;
}

// The kept categories' items, given every category PokeAPI has.
export function keptItems(categories: readonly RawItemCategory[]): NamedApiResource[] {
	const unclassified = categories.filter(
		(c) => c.pocket.name === "berries" && !KEPT_CATEGORIES.has(c.name) && !LEFT_OUT_BERRY_CATEGORIES.has(c.name),
	);
	if (unclassified.length > 0) throw new Error(`berry categories to keep or leave out: ${unclassified.map((c) => c.name).join(", ")}`);
	const missing = [...KEPT_CATEGORIES].filter((name) => !categories.some((c) => c.name === name));
	if (missing.length > 0) throw new Error(`kept categories PokeAPI no longer has: ${missing.join(", ")}`);

	const items = categories.filter((c) => KEPT_CATEGORIES.has(c.name)).flatMap((c) => c.items);
	for (const item of items) {
		if (item.name.endsWith("-z--bag")) throw new Error(`${item.name}: a Z-Crystal's bag copy`);
		if (item.name in HAND_KEPT_ITEMS) throw new Error(`${item.name}: a hand-kept item a kept category now has`);
	}
	return items;
}

// One record per name, the copy with the most game indices.
export function oneItemPerName<T extends RawHeldItem>(items: readonly T[]): Map<string, T> {
	const byName = new Map<string, T>();
	for (const item of items) {
		const seen = byName.get(item.name);
		if (!seen || item.game_indices.length > seen.game_indices.length) byName.set(item.name, item);
	}
	return byName;
}

// Flavor text carries the game's line breaks, form feeds and soft hyphens.
const oneLine = (text: string) => text.replace(/[\s\xad]+/g, " ").trim();

function firstGeneration(item: RawHeldItem): number {
	if (item.name in HAND_KEPT_ITEMS) return HAND_KEPT_ITEMS[item.name];
	if (item.game_indices.length > 0) {
		return Math.max(HELD_ITEMS_FROM_GEN, Math.min(...item.game_indices.map((g) => generationOf(g.generation))));
	}
	const gens = item.flavor_text_entries.flatMap((f) => ITEM_ONLY_VERSION_GROUPS[f.version_group.name] ?? []);
	if (gens.length === 0) throw new Error(`${item.name}: no game indices, and no flavor text from ${Object.keys(ITEM_ONLY_VERSION_GROUPS).join("/")}`);
	return Math.min(...gens);
}

function effectText(item: RawHeldItem): string {
	const effect = englishShortEffect(item);
	if (effect && oneLine(effect) !== "") return oneLine(effect);
	const rank = (group: string) => VERSION_GROUP_RELEASE_ORDER.indexOf(group);
	const newest = item.flavor_text_entries
		.filter((f) => f.language.name === "en")
		.sort((a, b) => rank(b.version_group.name) - rank(a.version_group.name))[0];
	if (!newest) throw new Error(`${item.name}: no English effect or flavor text`);
	return oneLine(newest.text);
}

export function toHoldableItem(item: RawHeldItem): HoldableItemTable[string] {
	const generation = firstGeneration(item);
	if (generation > GENERATIONS[GENERATIONS.length - 1].id) throw new Error(`${item.name}: Gen ${generation} is past the last generation`);
	return [generation, englishName(item), item.category.name, effectText(item)];
}
