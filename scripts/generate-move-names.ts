// Regenerates src/data/moveNames.json: every move a hand-written Team value
// can name, by its PokeAPI name (what the pickers write), with its English
// name and any old name a past game printed. So a move written the way a
// game prints it ("Vise Grip" is `vice-grip`, "Hi Jump Kick" is
// `high-jump-kick`) is matched offline, and every chip shows the English
// name. Committed rather than fetched at runtime, like holdableItems.json: it
// is stable until the next generation (src/data/CLAUDE.md). The ability table
// joins this script in #78 (spec #69, "Tables and generator").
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
// Keys: a move is matched by the letters and digits of its PokeAPI name,
// English name or old names (itemKey, src/data/holdableItems.ts). The run
// fails when two moves share a key, a PokeAPI name listed twice included,
// so a written value never finds two.
//
// Usage: bun run generate:move-names

import { writeFileSync } from "node:fs";
import { POKEAPI_BASE } from "../src/data/constants";
import { itemKey } from "../src/data/holdableItems";
import type { MoveNameTable } from "../src/data/moveNames";
import { idFromUrl } from "../src/data/normalize";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";

interface NamedResource {
	name: string;
	url: string;
}

interface RawMoveName {
	name: string;
	names: { name: string; language: NamedResource }[];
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

async function main() {
	const { count } = await fetchJson<{ count: number }>(`${POKEAPI_BASE}/move?limit=1`);
	const list = await fetchJson<{ results: NamedResource[] }>(`${POKEAPI_BASE}/move?limit=${count + 100}`);
	if (list.results.length !== count) throw new Error(`/move: ${list.results.length} of ${count}`);

	const zCopies = list.results.filter((m) => m.name.includes("--"));
	const oddCopies = zCopies.filter((m) => !/--(physical|special)$/.test(m.name));
	if (oddCopies.length > 0) throw new Error(`moves named with -- that aren't Z-move copies: ${oddCopies.map((m) => m.name).join(", ")}`);
	const shadow = list.results.filter((m) => idFromUrl(m.url) >= FIRST_NON_GAME_ID);
	const wanted = list.results.filter((m) => !m.name.includes("--") && idFromUrl(m.url) < FIRST_NON_GAME_ID);
	// Walked by the list's URLs, never a guessed name (src/data/CLAUDE.md).
	const moves = await fetchAll<RawMoveName>(wanted.map((m) => `${POKEAPI_BASE}/move/${idFromUrl(m.url)}`));

	// A PokeAPI name is a key too, so one listed under two ids fails the run
	// rather than keeping either copy unseen.
	const rows = new Map<string, [string, ...string[]]>();
	for (const move of moves) {
		const label = move.names.find((n) => n.language.name === "en")?.name;
		if (!label) throw new Error(`${move.name}: no English name`);
		if (rows.has(move.name)) throw new Error(`${move.name}: listed under two ids`);
		rows.set(move.name, [label]);
	}
	for (const [old, name] of Object.entries(OLD_MOVE_NAMES)) {
		const row = rows.get(name);
		if (!row) throw new Error(`OLD_MOVE_NAMES: ${old} points to ${name}, which the table doesn't hold`);
		row.push(old);
	}

	const owners = new Map<string, string>();
	const shared: string[] = [];
	for (const [name, written] of rows) {
		for (const key of new Set([name, ...written].map(itemKey))) {
			const owner = owners.get(key);
			if (key === "") shared.push(`${name}: a name with no letters or digits`);
			else if (owner !== undefined && owner !== name) shared.push(`${key}: ${owner} and ${name}`);
			owners.set(key, name);
		}
	}
	if (shared.length > 0) throw new Error(`keys two moves share:\n${shared.join("\n")}`);

	const sorted = [...rows].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	const table: MoveNameTable = Object.fromEntries(sorted);
	const path = new URL("../src/data/moveNames.json", import.meta.url);
	const json = JSON.stringify(table) + "\n";
	writeFileSync(path, json);
	console.log(`${sorted.length} of ${count} moves, ${json.length} bytes`);
	console.log(`left out: ${zCopies.length} Z-move copies, ${shadow.length} shadow moves`);
	console.log(`wrote ${path.pathname}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
