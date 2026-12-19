import { STAT_COLUMNS } from "../data/constants";
import type { AbilityEntry, ChainMember, DatedStats, EvYieldEntry, MegaFormDetail, PokedexTableRow, StatBlock } from "../data/types";
import { resolveDatedAbilities } from "./abilities";
import { resolveDatedStats } from "./stats";
import { resolveDatedTypes } from "./typing";

// Active Gen scoping (CONTEXT.md): a row's generation-tagged data is stored for
// every supported generation, and this is the one step that cuts it down to
// the user's Active Gen. Everything that shows a row takes an ActiveGenRow,
// which has no `*AllGens` fields, so reading unscoped data in a layout, a
// Field or a filter is a type error rather than a naming convention. (That
// convention was missed independently for the table cell, its tooltip, the
// detail page and the Quirks filter in one session.)
//
// - `types`: the typing at the Active Gen, by PokeAPI's dates
//   (resolveDatedTypes): Clefairy is Normal through Gen 5. A Mega form's and a
//   Chain member's go through scopeMegaForm and scopeChainMembers.
// - `abilities`: the abilities at the Active Gen, by PokeAPI's dates, per slot
//   (resolveDatedAbilities): Gengar has Levitate through Gen 6, and a hidden
//   ability is absent before Gen 5 where PokeAPI dates it. The Abilities panel,
//   the Ability filter and its list, and the Quirks all read this one list. A
//   Mega form's go through scopeMegaForm.
// - `stats`, `evYield`: each stat's value at the Active Gen, by PokeAPI's own
//   dates (resolveDatedStats). Generations 1 and 2 get the oldest values, Gen 2's
//   six stats and Gen 3's EVs. A Mega form's `stats` go through scopeMegaForm.
// - `heldItems`: only the Active Gen's rarities; an item with none is dropped
//   (Absorb Bulb, Diamond/Pearl only, disappears at Active Gen 3).
// - `encounterLocations`: only the Active Gen's locations, deduped by name and
//   sorted. describeEncounters formats them.

export interface HeldItemForGen {
	name: string;
	rarities: number[];
}

export interface ActiveEncounterLocation {
	name: string;
	region: string | null;
	method: "trade" | "gift" | "egg" | null;
	tradeFor: string | null;
}

export type AllGensField = "abilitiesAllGens" | "typesAllGens" | "statsAllGens" | "evYieldAllGens" | "heldItemsAllGens" | "encounterLocationsAllGens";

export type ActiveGen<T extends PokedexTableRow> = Omit<T, AllGensField> & {
	abilities: AbilityEntry[];
	types: string[];
	stats: StatBlock;
	evYield: EvYieldEntry[];
	heldItems: HeldItemForGen[];
	encounterLocations: ActiveEncounterLocation[];
};

export type ActiveGenRow = ActiveGen<PokedexTableRow>;

// Resolved per stat before the zeros go, so a yield that was or became 0 is
// right on both sides of the change.
function scopeEvYield(evYieldAllGens: DatedStats, activeGen: number): EvYieldEntry[] {
	const amounts = resolveDatedStats(evYieldAllGens, activeGen);
	return STAT_COLUMNS.filter((col) => amounts[col.key] > 0).map((col) => ({ stat: col.key, amount: amounts[col.key] }));
}

function scopeHeldItems(heldItemsAllGens: PokedexTableRow["heldItemsAllGens"], activeGen: number): HeldItemForGen[] {
	return heldItemsAllGens.flatMap((item) => {
		const rarities = item.rarities.filter((r) => r.generationId === activeGen).map((r) => r.value);
		return rarities.length === 0 ? [] : [{ name: item.name, rarities }];
	});
}

// A location's own region/method/tradeFor never vary by generation, so dedup
// by name alone is safe. Empty when the Pokemon isn't obtainable that way in
// this generation (evolve-only, legendary, or absent from ENCOUNTER_LOCATIONS).
function scopeEncounterLocations(
	encounterLocationsAllGens: PokedexTableRow["encounterLocationsAllGens"],
	activeGen: number,
): ActiveEncounterLocation[] {
	const byName = new Map<string, ActiveEncounterLocation>();
	for (const loc of encounterLocationsAllGens) {
		if (loc.generationId === activeGen) {
			byName.set(loc.name, { name: loc.name, region: loc.region, method: loc.method, tradeFor: loc.tradeFor });
		}
	}
	return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Memo per source row: the table rescopes every row on each streamed update
// (PokedexLoadState hands a new `rows` array, mostly the same row objects), and
// every row is drawn (ADR-0014), so a fresh object per row per update would
// re-render all of them. An unchanged row at an unchanged Active Gen gets back
// the identical scoped object; a new row object or a new Active Gen rescopes.
const memo = new WeakMap<PokedexTableRow, { activeGen: number; scoped: ActiveGenRow }>();

export function scopeToActiveGen<T extends PokedexTableRow>(row: T, activeGen: number): ActiveGen<T> {
	const hit = memo.get(row);
	if (hit && hit.activeGen === activeGen) return hit.scoped as ActiveGen<T>;
	const { abilitiesAllGens, typesAllGens, statsAllGens, evYieldAllGens, heldItemsAllGens, encounterLocationsAllGens, ...rest } = row;
	const scoped: ActiveGen<T> = {
		...rest,
		abilities: resolveDatedAbilities(abilitiesAllGens, activeGen),
		types: resolveDatedTypes(typesAllGens, activeGen),
		stats: resolveDatedStats(statsAllGens, activeGen),
		evYield: scopeEvYield(evYieldAllGens, activeGen),
		heldItems: scopeHeldItems(heldItemsAllGens, activeGen),
		encounterLocations: scopeEncounterLocations(encounterLocationsAllGens, activeGen),
	};
	memo.set(row, { activeGen, scoped });
	return scoped;
}

export type ActiveGenMegaForm = Omit<MegaFormDetail, "abilitiesAllGens" | "typesAllGens" | "statsAllGens"> & {
	abilities: AbilityEntry[];
	types: string[];
	stats: StatBlock;
};

// The same step for a Mega form, which is a detail of its base species and not
// a row. Below Gen 6 it shows the form's oldest known values.
export function scopeMegaForm(
	{ abilitiesAllGens, typesAllGens, statsAllGens, ...rest }: MegaFormDetail,
	activeGen: number,
): ActiveGenMegaForm {
	return {
		...rest,
		abilities: resolveDatedAbilities(abilitiesAllGens, activeGen),
		types: resolveDatedTypes(typesAllGens, activeGen),
		stats: resolveDatedStats(statsAllGens, activeGen),
	};
}

export type ActiveGenChainMember = Omit<ChainMember, "typesAllGens"> & { types: string[] };

// The same step for the Chain members an evolution chain draws, so each card's
// badges agree with the detail page's own above it.
export function scopeChainMembers(
	members: Record<number, ChainMember>,
	activeGen: number,
): Record<number, ActiveGenChainMember> {
	return Object.fromEntries(
		Object.entries(members).map(([id, { typesAllGens, ...rest }]) => [id, { ...rest, types: resolveDatedTypes(typesAllGens, activeGen) }]),
	);
}

export function scopeRowsToActiveGen(rows: readonly PokedexTableRow[], activeGen: number): ActiveGenRow[] {
	return rows.map((row) => scopeToActiveGen(row, activeGen));
}
