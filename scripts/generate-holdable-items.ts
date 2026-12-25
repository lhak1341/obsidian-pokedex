// Regenerates src/data/holdableItems.json, which nothing reads since the Data
// pack replaced it; both go with #106. It holds every item a Team member can be given to
// hold, by its PokeAPI item name. Which items, and how each is dated and
// described: held-items.ts.
//
// Usage: bun run generate:holdable-items

import { writeFileSync } from "node:fs";
import { GENERATIONS, POKEAPI_BASE } from "../src/data/constants";
import type { HoldableItemTable } from "../src/data/holdableItems";
import { idFromUrl } from "../src/data/normalize";
import type { NamedApiResource } from "../src/data/types";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";
import { HAND_KEPT_ITEMS, keptItems, oneItemPerName, type RawHeldItem, type RawItemCategory, toHoldableItem } from "./held-items";
import { byName } from "./named-records";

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

async function main() {
	const { count } = await fetchJson<{ count: number }>(`${POKEAPI_BASE}/item-category?limit=1`);
	const list = await fetchJson<{ results: NamedApiResource[] }>(`${POKEAPI_BASE}/item-category?limit=${count + 100}`);
	if (list.results.length !== count) throw new Error(`/item-category: ${list.results.length} of ${count}`);
	const wanted = keptItems(await fetchAll<RawItemCategory>(list.results.map((c) => c.url)));
	// Walked by the list's URLs, never a guessed name (src/data/CLAUDE.md).
	const items = await fetchAll<RawHeldItem>([
		...wanted.map((i) => `${POKEAPI_BASE}/item/${idFromUrl(i.url)}`),
		...Object.keys(HAND_KEPT_ITEMS).map((name) => `${POKEAPI_BASE}/item/${name}`),
	]);
	const rows = [...oneItemPerName(items).values()]
		.map((item): [string, HoldableItemTable[string]] => [item.name, toHoldableItem(item)])
		.sort(([a], [b]) => byName(a, b));
	const table: HoldableItemTable = Object.fromEntries(rows);

	const path = new URL("../src/data/holdableItems.json", import.meta.url);
	const json = JSON.stringify(table) + "\n";
	writeFileSync(path, json);
	const byGen = GENERATIONS.map((g) => `Gen ${g.id}: ${rows.filter(([, [gen]]) => gen === g.id).length}`).join(", ");
	console.log(`${rows.length} items from ${items.length} records, ${json.length} bytes (${byGen})`);
	console.log(`wrote ${path.pathname}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
