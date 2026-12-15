// Regenerates src/data/holdableItems.json: every item a Team member can be
// given to hold, by its PokeAPI item name (what a team note stores), with the
// generation it first exists in, its English name, its PokeAPI category and a
// short effect text. So the Team screen's item picker offers only items that
// exist in the team's generation, and its chip and Info popover work offline.
// Committed rather than fetched at runtime, like typeChart.json: it is stable
// until the next generation (src/data/CLAUDE.md).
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
// indices kept, and the others logged.
//
// Effect: the English `short_effect`, else the newest English flavor text
// (Gen IX and Z-A items have no effect entries).
//
// Usage: bun run generate:holdable-items

import { writeFileSync } from "node:fs";
import { GENERATIONS, POKEAPI_BASE, VERSION_GROUP_RELEASE_ORDER } from "../src/data/constants";
import { HELD_ITEMS_FROM_GEN, type HoldableItemTable } from "../src/data/holdableItems";
import { idFromUrl } from "../src/data/normalize";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";

interface NamedResource {
	name: string;
	url: string;
}

interface RawItemCategory {
	name: string;
	pocket: NamedResource;
	items: NamedResource[];
}

interface RawHoldableItem {
	name: string;
	category: NamedResource;
	names: { name: string; language: NamedResource }[];
	effect_entries: { short_effect: string; language: NamedResource }[];
	flavor_text_entries: { text: string; language: NamedResource; version_group: NamedResource }[];
	game_indices: { generation: NamedResource }[];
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
const HAND_KEPT_ITEMS: Readonly<Record<string, number>> = {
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

function generationOf(resource: NamedResource): number {
	const id = ROMAN[resource.name.replace(/^generation-/, "")];
	if (id === undefined) throw new Error(`unknown generation ${resource.name}`);
	return id;
}

async function fetchJson<T>(url: string): Promise<T> {
	return withRetry(async () => {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url} -> ${res.status}`);
		return (await res.json()) as T;
	});
}

// Every URL's response, in order; one that still fails after its retries
// fails the run (mapWithConcurrency itself swallows per-item errors).
async function fetchAll<T>(urls: string[]): Promise<T[]> {
	const out: T[] = new Array<T>(urls.length);
	const errors: unknown[] = [];
	await mapWithConcurrency(urls, 6, (url) => fetchJson<T>(url), (result) => {
		if ("error" in result) errors.push(result.error);
		else out[result.index] = result.value;
	});
	if (errors.length > 0) throw errors[0];
	return out;
}

// Flavor text carries the game's line breaks, form feeds and soft hyphens.
const oneLine = (text: string) => text.replace(/[\s\xad]+/g, " ").trim();

function firstGeneration(item: RawHoldableItem, fallbacks: string[]): number {
	if (item.game_indices.length > 0) {
		return Math.max(HELD_ITEMS_FROM_GEN, Math.min(...item.game_indices.map((g) => generationOf(g.generation))));
	}
	const gens = item.flavor_text_entries.flatMap((f) => ITEM_ONLY_VERSION_GROUPS[f.version_group.name] ?? []);
	if (gens.length === 0) throw new Error(`${item.name}: no game indices, and no flavor text from ${Object.keys(ITEM_ONLY_VERSION_GROUPS).join("/")}`);
	fallbacks.push(item.name);
	return Math.min(...gens);
}

function effectText(item: RawHoldableItem, flavorOnly: string[]): string {
	const effect = item.effect_entries.find((e) => e.language.name === "en")?.short_effect;
	if (effect && oneLine(effect) !== "") return oneLine(effect);
	const rank = (group: string) => VERSION_GROUP_RELEASE_ORDER.indexOf(group);
	const newest = item.flavor_text_entries
		.filter((f) => f.language.name === "en")
		.sort((a, b) => rank(b.version_group.name) - rank(a.version_group.name))[0];
	if (!newest) throw new Error(`${item.name}: no English effect or flavor text`);
	flavorOnly.push(item.name);
	return oneLine(newest.text);
}

async function main() {
	const { count } = await fetchJson<{ count: number }>(`${POKEAPI_BASE}/item-category?limit=1`);
	const list = await fetchJson<{ results: NamedResource[] }>(`${POKEAPI_BASE}/item-category?limit=${count + 100}`);
	if (list.results.length !== count) throw new Error(`/item-category: ${list.results.length} of ${count}`);
	const categories = await fetchAll<RawItemCategory>(list.results.map((c) => c.url));

	const unclassified = categories.filter(
		(c) => c.pocket.name === "berries" && !KEPT_CATEGORIES.has(c.name) && !LEFT_OUT_BERRY_CATEGORIES.has(c.name),
	);
	if (unclassified.length > 0) throw new Error(`berry categories to keep or leave out: ${unclassified.map((c) => c.name).join(", ")}`);
	const missing = [...KEPT_CATEGORIES].filter((name) => !categories.some((c) => c.name === name));
	if (missing.length > 0) throw new Error(`kept categories PokeAPI no longer has: ${missing.join(", ")}`);

	const wanted = categories.filter((c) => KEPT_CATEGORIES.has(c.name)).flatMap((c) => c.items);
	for (const item of wanted) {
		if (item.name.endsWith("-z--bag")) throw new Error(`${item.name}: a Z-Crystal's bag copy`);
	}
	// Walked by the list's URLs, never a guessed name (src/data/CLAUDE.md).
	const items = await fetchAll<RawHoldableItem>(wanted.map((i) => `${POKEAPI_BASE}/item/${idFromUrl(i.url)}`));
	const kept = new Set(items.map((i) => i.name));
	const twice = Object.keys(HAND_KEPT_ITEMS).filter((name) => kept.has(name));
	if (twice.length > 0) throw new Error(`hand-kept items a kept category now has: ${twice.join(", ")}`);
	const handKept = await fetchAll<RawHoldableItem>(Object.keys(HAND_KEPT_ITEMS).map((name) => `${POKEAPI_BASE}/item/${name}`));

	const byName = new Map<string, RawHoldableItem>();
	const dropped: string[] = [];
	for (const item of [...items, ...handKept]) {
		const seen = byName.get(item.name);
		if (seen) dropped.push(item.name);
		if (!seen || item.game_indices.length > seen.game_indices.length) byName.set(item.name, item);
	}

	const lastGeneration = GENERATIONS[GENERATIONS.length - 1].id;
	const fallbacks: string[] = [];
	const flavorOnly: string[] = [];
	const rows: [string, HoldableItemTable[string]][] = [];
	for (const item of byName.values()) {
		const generation = HAND_KEPT_ITEMS[item.name] ?? firstGeneration(item, fallbacks);
		if (generation > lastGeneration) throw new Error(`${item.name}: Gen ${generation} is past the last generation`);
		const label = item.names.find((n) => n.language.name === "en")?.name;
		if (!label) throw new Error(`${item.name}: no English name`);
		rows.push([item.name, [generation, label, item.category.name, effectText(item, flavorOnly)]]);
	}
	rows.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	const table: HoldableItemTable = Object.fromEntries(rows);

	const path = new URL("../src/data/holdableItems.json", import.meta.url);
	const json = JSON.stringify(table) + "\n";
	writeFileSync(path, json);
	const byGen = GENERATIONS.map((g) => `Gen ${g.id}: ${rows.filter(([, [gen]]) => gen === g.id).length}`).join(", ");
	console.log(`${rows.length} items, ${json.length} bytes (${byGen})`);
	console.log(`one name under two ids, one copy kept: ${dropped.join(", ") || "none"}`);
	console.log(`dated by flavor text (no game indices): ${fallbacks.join(", ") || "none"}`);
	console.log(`effect from flavor text (no short_effect): ${flavorOnly.length}`);
	console.log(`wrote ${path.pathname}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
