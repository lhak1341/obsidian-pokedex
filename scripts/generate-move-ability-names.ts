// Regenerates src/data/moveNames.json and src/data/abilityNames.json: every
// move and ability a hand-written Team value can name, by its PokeAPI name
// (what the pickers write), with its English name and, for a move, any old
// name a past game printed. So a value written the way a game prints it
// ("Vise Grip" is `vice-grip`, "Hi Jump Kick" is `high-jump-kick`, "Thick
// Fat" is `thick-fat`) is matched offline, and every chip shows the English
// name. Committed rather than fetched at runtime, like holdableItems.json: they
// are stable until the next generation (src/data/CLAUDE.md). Spec #69,
// "Tables and generator".
//
// Which moves (#73, probed 2026-12-16: 884 of 938): every PokeAPI move but
// - the 36 Z-move copies PokeAPI names `<z-move>--physical`/`--special`: no
//   Pokémon learns one, and a `--` name of any other shape fails the run;
// - the 18 Colosseum/XD shadow moves, ids 10001 and up.
// How many Pokémon learn a move doesn't matter: Struggle and the Max moves
// stay, so a real move is never read as a typo.
//
// Old names: OLD_MOVE_NAMES, kept by hand (#71). The run fails when a listed
// name points to a move the table doesn't hold. No Gen 5 game text was
// checked for old names: the list is the Gen 1-4 spellings #71 found, and a
// run-together spelling ("SolarBeam", "ThunderPunch") needs no entry, since
// its letters and digits already equal the English name's.
//
// Which abilities (#73, probed 2026-12-16: 315 of 375): every ability with
// `is_main_series: true`. How many species have one doesn't matter: Embody
// Aspect stays, so a real ability is never read as a typo.
//
// Keys: a record is matched by the letters and digits of its PokeAPI name,
// English name or old names (itemKey, src/data/holdableItems.ts). The run
// fails when two records of one table share a key, a PokeAPI name listed
// twice included, so a written value never finds two. The one exception is
// SHARED_ABILITY_KEYS (src/data/nameTable.ts): As One is two abilities with
// one English name, one per rider. Its shared key matches neither, and each
// slug its own: the ability picker writes the right one, and the plugin never
// guesses which was meant.
//
// Usage: bun run generate:move-ability-names

import { writeFileSync } from "node:fs";
import { POKEAPI_BASE } from "../src/data/constants";
import { itemKey } from "../src/data/holdableItems";
import type { AbilityNameTable } from "../src/data/abilityNames";
import type { MoveNameTable } from "../src/data/moveNames";
import { SHARED_ABILITY_KEYS } from "../src/data/nameTable";
import { idFromUrl } from "../src/data/normalize";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";

interface NamedResource {
	name: string;
	url: string;
}

interface RawName {
	name: string;
	names: { name: string; language: NamedResource }[];
}

interface RawAbilityName extends RawName {
	is_main_series: boolean;
}

// An old name as a game printed it -> the PokeAPI name of the move it became.
// Vise Grip needs none: it is `vice-grip`'s English name.
const OLD_MOVE_NAMES: Readonly<Record<string, string>> = {
	"Hi Jump Kick": "high-jump-kick",
	"Faint Attack": "feint-attack",
	SmellingSalt: "smelling-salts",
};

// PokeAPI's own ids for its non-game resources start here (shadow moves).
const FIRST_NON_GAME_ID = 10001;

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
async function fetchList(resource: string): Promise<{ count: number; results: NamedResource[] }> {
	const { count } = await fetchJson<{ count: number }>(`${POKEAPI_BASE}/${resource}?limit=1`);
	const list = await fetchJson<{ results: NamedResource[] }>(`${POKEAPI_BASE}/${resource}?limit=${count + 100}`);
	if (list.results.length !== count) throw new Error(`/${resource}: ${list.results.length} of ${count}`);
	return { count, results: list.results };
}

// name -> [English name], failing on a record without an English name or a
// PokeAPI name listed under two ids (a PokeAPI name is a key too, so neither
// copy is kept unseen).
function labelRows(records: readonly RawName[]): Map<string, [string, ...string[]]> {
	const rows = new Map<string, [string, ...string[]]>();
	for (const record of records) {
		const label = record.names.find((n) => n.language.name === "en")?.name;
		if (!label) throw new Error(`${record.name}: no English name`);
		if (rows.has(record.name)) throw new Error(`${record.name}: listed under two ids`);
		rows.set(record.name, [label]);
	}
	return rows;
}

// Fails the run on any key two records share, unless `allowed` lists it for
// exactly those records, and on an allowed key no longer shared.
function checkKeys(what: string, rows: ReadonlyMap<string, readonly string[]>, allowed: Readonly<Record<string, readonly string[]>> = {}) {
	const owners = new Map<string, string[]>();
	const shared: string[] = [];
	for (const [name, written] of rows) {
		for (const key of new Set([name, ...written].map(itemKey))) {
			if (key === "") shared.push(`${name}: a name with no letters or digits`);
			owners.set(key, [...(owners.get(key) ?? []), name]);
		}
	}
	const sameNames = (a: readonly string[], b: readonly string[]) => [...a].sort().join() === [...b].sort().join();
	for (const [key, names] of owners) {
		const allowedNames = allowed[key];
		if (names.length > 1 && !(allowedNames && sameNames(names, allowedNames))) shared.push(`${key}: ${names.join(" and ")}`);
	}
	for (const [key, names] of Object.entries(allowed)) {
		if (!sameNames(owners.get(key) ?? [], names)) shared.push(`${key}: allowed for ${names.join(" and ")}, held by ${(owners.get(key) ?? []).join(" and ") || "none"}`);
	}
	if (shared.length > 0) throw new Error(`keys two ${what} share:\n${shared.join("\n")}`);
}

function writeTable(file: string, rows: ReadonlyMap<string, [string, ...string[]]>): Record<string, [string, ...string[]]> {
	const sorted = [...rows].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	const table = Object.fromEntries(sorted);
	const path = new URL(`../src/data/${file}`, import.meta.url);
	const json = JSON.stringify(table) + "\n";
	writeFileSync(path, json);
	console.log(`wrote ${path.pathname}, ${json.length} bytes`);
	return table;
}

async function moveTable(): Promise<void> {
	const { count, results } = await fetchList("move");
	const zCopies = results.filter((m) => m.name.includes("--"));
	const oddCopies = zCopies.filter((m) => !/--(physical|special)$/.test(m.name));
	if (oddCopies.length > 0) throw new Error(`moves named with -- that aren't Z-move copies: ${oddCopies.map((m) => m.name).join(", ")}`);
	const shadow = results.filter((m) => idFromUrl(m.url) >= FIRST_NON_GAME_ID);
	const wanted = results.filter((m) => !m.name.includes("--") && idFromUrl(m.url) < FIRST_NON_GAME_ID);
	const rows = labelRows(await fetchAll<RawName>(wanted.map((m) => `${POKEAPI_BASE}/move/${idFromUrl(m.url)}`)));
	for (const [old, name] of Object.entries(OLD_MOVE_NAMES)) {
		const row = rows.get(name);
		if (!row) throw new Error(`OLD_MOVE_NAMES: ${old} points to ${name}, which the table doesn't hold`);
		row.push(old);
	}
	checkKeys("moves", rows);
	const table: MoveNameTable = writeTable("moveNames.json", rows);
	console.log(`${Object.keys(table).length} of ${count} moves; left out: ${zCopies.length} Z-move copies, ${shadow.length} shadow moves`);
}

async function abilityTable(): Promise<void> {
	const { count, results } = await fetchList("ability");
	const abilities = await fetchAll<RawAbilityName>(results.map((a) => `${POKEAPI_BASE}/ability/${idFromUrl(a.url)}`));
	const rows = labelRows(abilities.filter((a) => a.is_main_series));
	checkKeys("abilities", rows, SHARED_ABILITY_KEYS);
	const table: AbilityNameTable = writeTable("abilityNames.json", rows);
	console.log(`${Object.keys(table).length} of ${count} abilities; left out: ${count - Object.keys(table).length} not main-series`);
}

async function main() {
	await moveTable();
	await abilityTable();
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
