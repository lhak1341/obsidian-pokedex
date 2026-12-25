// The type chart of every generation from PokeAPI's /type records, grouped into
// eras of consecutive generations whose charts are identical (Gen 1, Gens 2-5,
// Gens 6-9 as of 2026-12). Shared by the Data pack's builder (pack-builder.ts)
// and the older generate-type-chart.ts, whose table the plugin still reads.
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
// TYPE_INTRODUCED_GEN. src/data/typeChart.test.ts diffs the older
// table against game data, and committed-pack.test.ts the pack's chart against
// that table.

import { GENERATIONS, TYPE_INTRODUCED_GEN, TYPE_NAMES, type TypeName } from "../src/data/constants";
import { idFromUrl } from "../src/data/normalize";
import type { TypeChartEra } from "../src/data/typeChart";
import type { NamedApiResource } from "../src/data/types";

const EXCLUDED_TYPES = new Set(["unknown", "shadow", "stellar"]);

interface DamageRelations {
	no_damage_to: NamedApiResource[];
	half_damage_to: NamedApiResource[];
	double_damage_to: NamedApiResource[];
	no_damage_from: NamedApiResource[];
	half_damage_from: NamedApiResource[];
	double_damage_from: NamedApiResource[];
}

export interface RawType {
	name: string;
	generation: NamedApiResource;
	damage_relations: DamageRelations;
	past_damage_relations: { generation: NamedApiResource; damage_relations: DamageRelations }[];
}

// The list's types that Pokémon have; one TYPE_NAMES lacks fails the run.
export function battleTypes(list: readonly NamedApiResource[]): NamedApiResource[] {
	const battle = list.filter((entry) => !EXCLUDED_TYPES.has(entry.name));
	const unknownNames = battle.map((entry) => entry.name).filter((name) => !(TYPE_NAMES as readonly string[]).includes(name));
	if (unknownNames.length > 0) throw new Error(`PokeAPI types missing from TYPE_NAMES: ${unknownNames.join(", ")}`);
	return battle;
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
		const lists: [NamedApiResource[], NamedApiResource[], number][] = [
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

export function typeChartEras(records: readonly RawType[]): TypeChartEra[] {
	const types = new Map<TypeName, RawType>();
	for (const raw of records) {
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
	return eras;
}
