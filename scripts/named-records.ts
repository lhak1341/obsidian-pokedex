// The moves and abilities a hand-written Team value can name, each with its
// English name and, for a move, any old name a past game printed. Shared by
// the Data pack's builder (pack-builder.ts) and the older
// generate-move-ability-names.ts, whose tables the plugin still reads. Spec
// #69, "Tables and generator".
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
// English name or old names (itemKey, src/data/nameKeys.ts). Two records of
// one kind never share a key, a PokeAPI name listed twice included, so a
// written value never finds two (sharedKeys). The one exception is
// SHARED_ABILITY_KEYS.

import { itemKey } from "../src/data/nameKeys";
import type { NameTable } from "../src/data/nameTable";
import { idFromUrl } from "../src/data/normalize";
import type { NamedApiResource } from "../src/data/types";

export interface RawName {
	name: string;
	names: { name: string; language: NamedApiResource }[];
}

export interface RawAbilityName extends RawName {
	is_main_series: boolean;
}

// A record's PokeAPI name, then its English name and old names.
export type NamedRow = [name: string, written: NameTable[string]];

// An old name as a game printed it -> the PokeAPI name of the move it became.
// Vise Grip needs none: it is `vice-grip`'s English name.
export const OLD_MOVE_NAMES: Readonly<Record<string, string>> = {
	"Hi Jump Kick": "high-jump-kick",
	"Faint Attack": "feint-attack",
	SmellingSalt: "smelling-salts",
};

// PokeAPI's own ids for its non-game resources start here (shadow moves).
const FIRST_NON_GAME_ID = 10001;

// The moves a Pokémon can have in a game, of PokeAPI's whole list.
export function gameMoves(list: readonly NamedApiResource[]): NamedApiResource[] {
	const oddCopies = list.filter((m) => m.name.includes("--") && !/--(physical|special)$/.test(m.name));
	if (oddCopies.length > 0) throw new Error(`moves named with -- that aren't Z-move copies: ${oddCopies.map((m) => m.name).join(", ")}`);
	return list.filter((m) => !m.name.includes("--") && idFromUrl(m.url) < FIRST_NON_GAME_ID);
}

export function englishName(record: RawName): string {
	const label = record.names.find((n) => n.language.name === "en")?.name;
	if (!label) throw new Error(`${record.name}: no English name`);
	return label;
}

export const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// Each record's names, by PokeAPI name.
export function namedRows(records: readonly RawName[]): NamedRow[] {
	return records.map((record): NamedRow => [record.name, [englishName(record)]]).sort(([a], [b]) => byName(a, b));
}

export function moveRows(records: readonly RawName[]): NamedRow[] {
	const rows = namedRows(records);
	for (const [old, name] of Object.entries(OLD_MOVE_NAMES)) {
		const row = rows.find(([move]) => move === name);
		if (!row) throw new Error(`OLD_MOVE_NAMES: ${old} points to ${name}, which is no move of the list`);
		row[1].push(old);
	}
	return rows;
}

// Every key two records share ("asone: as-one-glastrier and as-one-spectrier"),
// unless `allowed` lists it for exactly those records, and every allowed key
// no longer shared.
export function sharedKeys(rows: Iterable<readonly [name: string, written: readonly string[]]>, allowed: Readonly<Record<string, readonly string[]>> = {}): string[] {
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
	return shared;
}
