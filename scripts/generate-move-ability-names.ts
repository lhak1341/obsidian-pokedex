// Regenerates src/data/moveNames.json and src/data/abilityNames.json, which
// nothing reads since the Data pack replaced them; all go with #106. They hold every move and
// ability a hand-written Team value can name, by its PokeAPI name. Which ones,
// and how they are matched: named-records.ts. The run fails when two records
// of one table share a key.
//
// Usage: bun run generate:move-ability-names

import { writeFileSync } from "node:fs";
import { POKEAPI_BASE } from "../src/data/constants";
import { SHARED_ABILITY_KEYS } from "../src/data/nameKeys";
import type { NameTable } from "../src/data/nameTable";
import { idFromUrl } from "../src/data/normalize";
import type { NamedApiResource } from "../src/data/types";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";
import { gameMoves, moveRows, type NamedRow, namedRows, type RawAbilityName, type RawName, sharedKeys } from "./named-records";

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

// Every record of a list endpoint, walked by the list's URLs, never a guessed
// name (src/data/CLAUDE.md), at a limit above its count.
async function fetchList(resource: string): Promise<{ count: number; results: NamedApiResource[] }> {
	const { count } = await fetchJson<{ count: number }>(`${POKEAPI_BASE}/${resource}?limit=1`);
	const list = await fetchJson<{ results: NamedApiResource[] }>(`${POKEAPI_BASE}/${resource}?limit=${count + 100}`);
	if (list.results.length !== count) throw new Error(`/${resource}: ${list.results.length} of ${count}`);
	return { count, results: list.results };
}

function writeTable(what: string, file: string, rows: NamedRow[], allowed?: Readonly<Record<string, readonly string[]>>): void {
	const shared = sharedKeys(rows, allowed);
	if (shared.length > 0) throw new Error(`keys two ${what} share:\n${shared.join("\n")}`);
	const table: NameTable = Object.fromEntries(rows);
	const path = new URL(`../src/data/${file}`, import.meta.url);
	const json = JSON.stringify(table) + "\n";
	writeFileSync(path, json);
	console.log(`wrote ${path.pathname}, ${json.length} bytes`);
}

async function moveTable(): Promise<void> {
	const { count, results } = await fetchList("move");
	const wanted = gameMoves(results);
	const rows = moveRows(await fetchAll<RawName>(wanted.map((m) => `${POKEAPI_BASE}/move/${idFromUrl(m.url)}`)));
	writeTable("moves", "moveNames.json", rows);
	console.log(`${rows.length} of ${count} moves; left out: ${count - rows.length} Z-move copies and shadow moves`);
}

async function abilityTable(): Promise<void> {
	const { count, results } = await fetchList("ability");
	const abilities = await fetchAll<RawAbilityName>(results.map((a) => `${POKEAPI_BASE}/ability/${idFromUrl(a.url)}`));
	const rows = namedRows(abilities.filter((a) => a.is_main_series));
	writeTable("abilities", "abilityNames.json", rows, SHARED_ABILITY_KEYS);
	console.log(`${rows.length} of ${count} abilities; left out: ${count - rows.length} not main-series`);
}

async function main() {
	await moveTable();
	await abilityTable();
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
