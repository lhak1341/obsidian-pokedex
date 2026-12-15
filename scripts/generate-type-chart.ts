// Regenerates src/data/typeChart.json: the type chart of every generation,
// grouped into eras of consecutive generations whose charts are identical
// (Gen 1, Gens 2-5, Gens 6-9 as of 2026-12). Committed rather than fetched at
// runtime, like evolutionStages.json: it is stable until the next generation.
//
// Read from PokeAPI's /type/{name}:
// - `damage_relations` is the current chart. Each `past_damage_relations`
//   entry is a full snapshot of all six lists, and its `generation` is the
//   LAST generation it applied (Steel's resistances to Ghost and Dark, lost in
//   Gen 6, are filed under generation-v). So a generation takes the earliest
//   past entry whose generation is at or after it, else the current lists.
// - A type not yet introduced is dropped on both sides: Fighting has no past
//   entries, yet its lists name Steel, Dark and Fairy.
// - A pair no list names is 1x. `unknown`, `shadow` and `stellar` (empty
//   lists, no battle typing) are excluded by name.
// The era boundaries are not assumed: each generation's chart is built on its
// own and consecutive equal ones are merged. Every change is recorded on both
// the attacking type (`*_to`) and the defending type (`*_from`); the
// script builds the chart from each side and fails if they disagree, and
// fails if PokeAPI dates a type's arrival differently from
// TYPE_INTRODUCED_GEN. src/data/typeChart.test.ts diffs the result against
// game data.
//
// Usage: bun run generate:type-chart

import { writeFileSync } from "node:fs";
import { GENERATIONS, POKEAPI_BASE, TYPE_INTRODUCED_GEN, TYPE_NAMES, type TypeName } from "../src/data/constants";
import { idFromUrl } from "../src/data/normalize";
import type { TypeChartEra } from "../src/data/typeChart";
import { withRetry } from "../src/utils/retry";

const EXCLUDED_TYPES = new Set(["unknown", "shadow", "stellar"]);

interface NamedRef {
	name: string;
	url: string;
}

interface DamageRelations {
	no_damage_to: NamedRef[];
	half_damage_to: NamedRef[];
	double_damage_to: NamedRef[];
	no_damage_from: NamedRef[];
	half_damage_from: NamedRef[];
	double_damage_from: NamedRef[];
}

interface RawType {
	name: string;
	generation: NamedRef;
	damage_relations: DamageRelations;
	past_damage_relations: { generation: NamedRef; damage_relations: DamageRelations }[];
}

async function fetchJson<T>(url: string): Promise<T> {
	return withRetry(async () => {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url} -> ${res.status}`);
		return (await res.json()) as T;
	});
}

function relationsAt(type: RawType, generation: number): DamageRelations {
	const past = type.past_damage_relations
		.map((entry) => ({ throughGen: idFromUrl(entry.generation.url), relations: entry.damage_relations }))
		.sort((a, b) => a.throughGen - b.throughGen);
	return past.find((entry) => entry.throughGen >= generation)?.relations ?? type.damage_relations;
}

type Grid = Map<string, number>; // "attacking>defending" -> multiplier, non-1x pairs only

function setPair(grid: Grid, attacking: string, defending: string, multiplier: number, side: string) {
	const key = `${attacking}>${defending}`;
	const existing = grid.get(key);
	if (existing !== undefined && existing !== multiplier) {
		throw new Error(`${side} lists name ${key} as both ${existing}x and ${multiplier}x`);
	}
	grid.set(key, multiplier);
}

function chartForGeneration(types: Map<TypeName, RawType>, generation: number): { types: TypeName[]; grid: Grid } {
	const present = TYPE_NAMES.filter((type) => (TYPE_INTRODUCED_GEN[type] ?? 1) <= generation);
	const isPresent = (name: string): boolean => (present as readonly string[]).includes(name);
	const attackSide: Grid = new Map();
	const defendSide: Grid = new Map();

	for (const type of present) {
		const raw = types.get(type);
		if (!raw) throw new Error(`PokeAPI has no type "${type}"`);
		const relations = relationsAt(raw, generation);
		const lists: [NamedRef[], NamedRef[], number][] = [
			[relations.double_damage_to, relations.double_damage_from, 2],
			[relations.half_damage_to, relations.half_damage_from, 0.5],
			[relations.no_damage_to, relations.no_damage_from, 0],
		];
		for (const [to, from, multiplier] of lists) {
			for (const target of to) if (isPresent(target.name)) setPair(attackSide, type, target.name, multiplier, "attacking");
			for (const source of from) if (isPresent(source.name)) setPair(defendSide, source.name, type, multiplier, "defending");
		}
	}

	const disagreements = [...new Set([...attackSide.keys(), ...defendSide.keys()])]
		.filter((key) => attackSide.get(key) !== defendSide.get(key))
		.map((key) => `${key}: attacking side ${attackSide.get(key) ?? 1}x, defending side ${defendSide.get(key) ?? 1}x`);
	if (disagreements.length > 0) {
		throw new Error(`Gen ${generation}: PokeAPI's two sides disagree:\n${disagreements.join("\n")}`);
	}
	return { types: present, grid: attackSide };
}

function toEraChart(types: TypeName[], grid: Grid): TypeChartEra["chart"] {
	const chart: TypeChartEra["chart"] = {};
	for (const attacking of types) {
		const row: Partial<Record<TypeName, number>> = {};
		for (const defending of types) {
			const multiplier = grid.get(`${attacking}>${defending}`);
			if (multiplier !== undefined) row[defending] = multiplier;
		}
		chart[attacking] = row;
	}
	return chart;
}

async function main() {
	const list = await fetchJson<{ results: { name: string; url: string }[] }>(`${POKEAPI_BASE}/type?limit=100`);
	const battleTypes = list.results.filter((entry) => !EXCLUDED_TYPES.has(entry.name));
	const unknownNames = battleTypes.map((entry) => entry.name).filter((name) => !(TYPE_NAMES as readonly string[]).includes(name));
	if (unknownNames.length > 0) throw new Error(`PokeAPI types missing from TYPE_NAMES: ${unknownNames.join(", ")}`);

	const types = new Map<TypeName, RawType>();
	for (const entry of battleTypes) {
		const raw = await fetchJson<RawType>(entry.url);
		const type = raw.name as TypeName;
		const introduced = idFromUrl(raw.generation.url);
		if (introduced !== (TYPE_INTRODUCED_GEN[type] ?? 1)) {
			throw new Error(`PokeAPI dates ${type} to Gen ${introduced}, TYPE_INTRODUCED_GEN to Gen ${TYPE_INTRODUCED_GEN[type] ?? 1}`);
		}
		types.set(type, raw);
	}

	const eras: TypeChartEra[] = [];
	let previousKey = "";
	for (const { id } of GENERATIONS) {
		const { types: present, grid } = chartForGeneration(types, id);
		const chart = toEraChart(present, grid);
		const key = JSON.stringify({ present, chart });
		if (key === previousKey) {
			eras[eras.length - 1].generations.push(id);
		} else {
			eras.push({ generations: [id], types: present, chart });
			previousKey = key;
		}
	}

	const path = new URL("../src/data/typeChart.json", import.meta.url);
	writeFileSync(path, JSON.stringify(eras) + "\n");
	for (const era of eras) {
		console.log(`Gens ${era.generations.join(",")}: ${era.types.length} types`);
	}
	console.log(`wrote ${path.pathname}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
