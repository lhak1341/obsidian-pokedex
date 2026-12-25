import { bundledPack } from "./bundledPack";
import type { TypeName } from "./constants";

// The type chart by generation, from the Data pack (PokeAPI's damage
// relations: scripts/type-chart.ts). Consecutive generations with the same
// chart share one era: Gen 1, Gens 2-5 and Gens 6-9 as of 2026-12.
// typeChart.test.ts diffs every era against game data; generationTables.test.ts
// checks the eras against GENERATIONS.
export interface TypeChartEra {
	generations: number[];
	// Exactly the types that exist in these generations, in TYPE_NAMES order.
	types: TypeName[];
	// chart[attacking][defending], holding only the pairs that are not 1x.
	chart: Partial<Record<TypeName, Partial<Record<TypeName, number>>>>;
}

export function typeChartEras(): readonly TypeChartEra[] {
	return bundledPack.records("typeChart");
}

export function typeChartEra(generation: number): TypeChartEra | undefined {
	return typeChartEras().find((era) => era.generations.includes(generation));
}

// A pair the era's chart does not name is 1x. That includes a type outside
// era.types (Fairy in Gen 5), so a caller judging a generation filters to
// era.types first.
export function typeMultiplier(era: TypeChartEra, attacking: TypeName, defending: TypeName): number {
	return era.chart[attacking]?.[defending] ?? 1;
}
