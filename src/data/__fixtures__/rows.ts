import { resolveGenerationId } from "../constants";
import type { PackRow } from "../packParts";
import type { DatedStats, EvolutionNode, EvYieldEntry, PokedexTableRow, StatBlock } from "../types";
import { type ActiveGenRow, scopeToActiveGen } from "../../utils/activeGenScope";

// What a test may state about a row: any of its fields, or `abilities` (the
// regular abilities' names, in slot order) / `types` / `stats` / `evYield` as
// plain values for a pokemon whose own never changed between generations.
export type RowOverrides = Partial<PokedexTableRow> & {
	abilities?: string[];
	types?: string[];
	stats?: StatBlock;
	evYield?: EvYieldEntry[];
};

const NO_EVS: StatBlock = { hp: 0, attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0 };

function unchanged(values: StatBlock): DatedStats {
	return { current: values, past: [] };
}

// The one place a PokedexTableRow literal is spelled out for tests, so a new
// required field is a single edit here (tsc fails the return type until it is
// added). A plain row models a default-variety Pokemon: id, dexNumber and
// generationId are always consistent. Use makeRegionalFormRow for the
// id !== dexNumber shape — never derive its generationId, the dex number's
// range is the wrong generation for every regional form.
export function makeRow({ abilities, types, stats, evYield, ...overrides }: RowOverrides = {}): PokedexTableRow {
	const id = overrides.id ?? 1;
	const dexNumber = overrides.dexNumber ?? id;
	return {
		id,
		dexNumber,
		formLabel: null,
		generationId: resolveGenerationId(dexNumber),
		name: "bulbasaur",
		pokemonName: "bulbasaur",
		typesAllGens: { current: types ?? ["grass", "poison"], past: [] },
		statsAllGens: unchanged(stats ?? { hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 }),
		evYieldAllGens: unchanged({ ...NO_EVS, ...Object.fromEntries((evYield ?? []).map((y) => [y.stat, y.amount])) }),
		abilitiesAllGens: {
			current: (abilities ?? ["overgrow"]).map((name, i) => ({ slot: i + 1, name, isHidden: false })),
			past: [],
		},
		levelUpMoveNames: [],
		heldItemsAllGens: [],
		encounterLocationsAllGens: [],
		height: 7,
		weight: 69,
		catchRate: 45,
		hatchCounter: 20,
		rarity: "normal",
		isBaby: false,
		canMegaEvolve: false,
		canGigantamax: false,
		evolutionStages: 0,
		isFinalStage: false,
		evolutionChainId: null,
		...overrides,
	};
}

// A row as the Data pack holds it: its capture places are another part.
export function makePackRow(overrides: Omit<RowOverrides, "encounterLocationsAllGens"> = {}): PackRow {
	const { encounterLocationsAllGens: _places, ...row } = makeRow(overrides);
	return row;
}

// A regional-form row (e.g. Alolan Rattata: id 10091, dexNumber 19, generationId
// 7): shares the base's dexNumber, but carries its own id, generation and label.
export function makeRegionalFormRow(
	base: PokedexTableRow,
	form: { id: number; generationId: number; formLabel: string; name?: string; pokemonName?: string },
): PokedexTableRow {
	return {
		...base,
		...form,
		name: form.name ?? `${form.formLabel.toLowerCase()} ${base.name}`,
		pokemonName: form.pokemonName ?? `${base.pokemonName}-${form.formLabel.toLowerCase()}`,
	};
}

// A row as every layout, Field, filter and sort receives it: scoped to an
// Active Gen (activeGenScope.ts). Overrides are the unscoped row's, so a test
// states a row's every-generation data and the generation it is viewed at.
// The default, 9, is the latest and suits a test that ignores Active Gen.
export function makeActiveGenRow(overrides: RowOverrides = {}, activeGen = 9): ActiveGenRow {
	return scopeToActiveGen(makeRow(overrides), activeGen);
}

// One member of an evolution chain, reached by nothing in particular.
export function makeEvolutionNode(overrides: Partial<EvolutionNode> = {}): EvolutionNode {
	return {
		id: 2,
		dexNumber: 2,
		formLabel: null,
		name: "evolved",
		minLevel: null,
		trigger: null,
		item: null,
		minHappiness: null,
		timeOfDay: null,
		heldItem: null,
		minBeauty: null,
		relativePhysicalStats: null,
		location: null,
		knownMove: null,
		partySpecies: null,
		gender: null,
		tradeSpecies: null,
		needsOverworldRain: false,
		turnUpsideDown: false,
		region: null,
		minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null,
		children: [],
		...overrides,
	};
}
