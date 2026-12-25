import { describe, expect, it } from "vitest";
import type { PokedexTableRow } from "../data/types";
import { EMPTY_FILTERS, type FilterContext, familyOnlyIds, filterPokemon as filterPokemonIn } from "./filterPokemon";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import { type ActiveGenRow, scopeRowsToActiveGen } from "./activeGenScope";
import { FILTER_GROUP_KEYS } from "./filterGroups";
import { bundledPack } from "../data/bundledPack";
import { pokemonNameText } from "./pokemonDisplay";
import { SAMPLE_ROWS, sampleFilters } from "./__fixtures__/filterGroupSamples";

// filterPokemon takes rows already scoped to an Active Gen (ActiveGenRow).
// Tests keep stating unscoped rows and scope them here; 3 is the generation
// the held-item fixtures below are tagged with, and a test about scoping
// passes its own.
function filterPokemon(
	rows: PokedexTableRow[],
	filters: Parameters<typeof filterPokemonIn>[1],
	{ activeGen = 3, ...context }: FilterContext & { activeGen?: number } = {},
): ActiveGenRow[] {
	return filterPokemonIn(scopeRowsToActiveGen(rows, activeGen), filters, context);
}

const rows: PokedexTableRow[] = [
	makeRow({ id: 1, name: "bulbasaur", types: ["grass", "poison"], abilities: ["overgrow"] }),
	makeRow({ id: 4, name: "charmander", types: ["fire"], abilities: ["blaze"], stats: { hp: 39, attack: 52, defense: 43, specialAttack: 60, specialDefense: 50, speed: 65 } }),
	makeRow({ id: 6, name: "charizard", types: ["fire", "flying"], abilities: ["blaze"], stats: { hp: 78, attack: 84, defense: 78, specialAttack: 109, specialDefense: 85, speed: 100 } }),
	makeRow({ id: 152, name: "chikorita", types: ["grass"], abilities: ["overgrow"] }),
	makeRow({ id: 144, name: "articuno", types: ["ice", "flying"], abilities: ["pressure"], rarity: "legendary" }),
	makeRow({ id: 151, name: "mew", types: ["psychic"], abilities: ["synchronize"], rarity: "mythical" }),
];

describe("filterPokemon", () => {
	it("returns all rows when filters are empty", () => {
		expect(filterPokemon(rows, EMPTY_FILTERS)).toHaveLength(6);
	});

	it("matches search by name substring", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, search: "char" });
		expect(result.map((r) => r.name)).toEqual(["charmander", "charizard"]);
	});

	it("matches search by exact dex number", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, search: "6" });
		expect(result.map((r) => r.name)).toEqual(["charizard"]);
	});

	it("requires ALL selected types to be present (dual-type search)", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, types: ["fire", "flying"] });
		expect(result.map((r) => r.name)).toEqual(["charizard"]);
	});

	it("filters by generation range", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, generations: [2] });
		expect(result.map((r) => r.name)).toEqual(["chikorita"]);
	});

	it("filters by inclusive stat range", () => {
		const result = filterPokemon(rows, {
			...EMPTY_FILTERS,
			statRanges: { speed: { min: 90, max: 255 } },
		});
		expect(result.map((r) => r.name)).toEqual(["charizard"]);
	});

	it("matches ANY selected ability", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, abilities: ["blaze"] });
		expect(result.map((r) => r.name)).toEqual(["charmander", "charizard"]);
	});

	it("matches ANY selected rarity", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, rarities: ["legendary", "mythical"] });
		expect(result.map((r) => r.name)).toEqual(["articuno", "mew"]);
	});

	it("matches ANY selected EV yield stat, regardless of amount or co-yielded stats", () => {
		const evRows: PokedexTableRow[] = [
			makeRow({ id: 1, name: "bulbasaur", evYield: [{ stat: "specialAttack", amount: 1 }] }),
			makeRow({ id: 2, name: "ivysaur", evYield: [{ stat: "specialAttack", amount: 1 }, { stat: "specialDefense", amount: 1 }] }),
			makeRow({ id: 4, name: "charmander", evYield: [{ stat: "speed", amount: 1 }] }),
			makeRow({ id: 7, name: "squirtle", evYield: [] }),
		];

		const result = filterPokemon(evRows, { ...EMPTY_FILTERS, evStats: ["specialAttack"] });

		expect(result.map((r) => r.name)).toEqual(["bulbasaur", "ivysaur"]);
	});

	it("matches ANY selected quirk, across held-item/ability/move-based checks alike", () => {
		const quirkRows: PokedexTableRow[] = [
			makeRow({ id: 1, name: "bulbasaur", abilities: ["overgrow"] }),
			makeRow({ id: 190, name: "aipom", abilities: ["pickup"] }),
			makeRow({ id: 302, name: "sableye", levelUpMoveNames: ["covet"] }),
			makeRow({ id: 12, name: "butterfree", heldItemsAllGens: [{ name: "silver-powder", rarities: [{ value: 50, generationId: 3 }] }] }),
			makeRow({ id: 7, name: "squirtle", abilities: ["torrent"], levelUpMoveNames: [] }),
		];

		const result = filterPokemon(quirkRows, { ...EMPTY_FILTERS, quirks: ["pickup", "covet", "held-item"] });

		expect(result.map((r) => r.name)).toEqual(["aipom", "sableye", "butterfree"]);
	});

	it("held-item quirk is scoped to activeGen, same as the table cell/tooltip", () => {
		const quirkRows: PokedexTableRow[] = [
			// Gen 3-only item: matches at activeGen 3, not at activeGen 4.
			makeRow({ id: 12, name: "butterfree", heldItemsAllGens: [{ name: "silver-powder", rarities: [{ value: 50, generationId: 3 }] }] }),
			// No held item at all, any generation.
			makeRow({ id: 7, name: "squirtle", heldItemsAllGens: [] }),
		];

		expect(
			filterPokemon(quirkRows, { ...EMPTY_FILTERS, quirks: ["held-item"] }, { activeGen: 3 }).map((r) => r.name),
		).toEqual(["butterfree"]);
		expect(
			filterPokemon(quirkRows, { ...EMPTY_FILTERS, quirks: ["held-item"] }, { activeGen: 4 }),
		).toHaveLength(0);
	});

	it("matches ALL selected traits (AND semantics), across id/boolean checks alike", () => {
		const traitRows: PokedexTableRow[] = [
			makeRow({ id: 138, name: "omanyte" }), // fossil only
			makeRow({ id: 1, name: "bulbasaur", isBaby: true, canMegaEvolve: true }), // baby + mega
			makeRow({ id: 4, name: "charmander", isBaby: true }), // baby only (no mega)
			makeRow({ id: 6, name: "charizard", canMegaEvolve: true, canGigantamax: true }),
		];

		expect(
			filterPokemon(traitRows, { ...EMPTY_FILTERS, traits: ["fossil"] }).map((r) => r.name),
		).toEqual(["omanyte"]);
		expect(
			filterPokemon(traitRows, { ...EMPTY_FILTERS, traits: ["baby", "mega"] }).map((r) => r.name),
		).toEqual(["bulbasaur"]);
		expect(
			filterPokemon(traitRows, { ...EMPTY_FILTERS, traits: ["mega", "gigantamax"] }).map((r) => r.name),
		).toEqual(["charizard"]);
	});

	it("buckets the no-evolution/one-evolution/two-plus-evolutions traits off evolutionStages, ANDed like any other trait", () => {
		const stageRows: PokedexTableRow[] = [
			makeRow({ id: 128, name: "tauros", evolutionStages: 0 }),
			makeRow({ id: 172, name: "pichu", evolutionStages: 1, isBaby: true }),
			makeRow({ id: 25, name: "pikachu", evolutionStages: 1 }),
			makeRow({ id: 1, name: "bulbasaur", evolutionStages: 2 }),
		];

		expect(
			filterPokemon(stageRows, { ...EMPTY_FILTERS, traits: ["no-evolution"] }).map((r) => r.name),
		).toEqual(["tauros"]);
		expect(
			filterPokemon(stageRows, { ...EMPTY_FILTERS, traits: ["two-plus-evolutions"] }).map((r) => r.name),
		).toEqual(["bulbasaur"]);
		// AND semantics composes meaningfully with an unrelated trait...
		expect(
			filterPokemon(stageRows, { ...EMPTY_FILTERS, traits: ["one-evolution", "baby"] }).map((r) => r.name),
		).toEqual(["pichu"]);
		// ...but two evolution-stage buckets together are mutually exclusive per
		// row, same as any other non-overlapping Traits combo — not a bug, just
		// an always-empty query.
		expect(
			filterPokemon(stageRows, { ...EMPTY_FILTERS, traits: ["no-evolution", "one-evolution"] }).map((r) => r.name),
		).toEqual([]);
	});

	it("last-stage is the row's own (not the whole-family bucket) and includes No Evolution too", () => {
		const stageRows: PokedexTableRow[] = [
			// Single-stage family — its own last (and only) stage.
			makeRow({ id: 128, name: "tauros", evolutionStages: 0, isFinalStage: true }),
			// 3-stage family: only the final member is isFinalStage.
			makeRow({ id: 4, name: "charmander", evolutionStages: 2, isFinalStage: false }),
			makeRow({ id: 5, name: "charmeleon", evolutionStages: 2, isFinalStage: false }),
			makeRow({ id: 6, name: "charizard", evolutionStages: 2, isFinalStage: true }),
		];

		expect(
			filterPokemon(stageRows, { ...EMPTY_FILTERS, traits: ["last-stage"] }).map((r) => r.name),
		).toEqual(["tauros", "charizard"]);
		// Combines meaningfully (AND) with the whole-family bucket, unlike the
		// buckets among themselves: finds only the fully-evolved multi-stage
		// member, not every last-stage species.
		expect(
			filterPokemon(stageRows, { ...EMPTY_FILTERS, traits: ["last-stage", "two-plus-evolutions"] }).map((r) => r.name),
		).toEqual(["charizard"]);
	});

	it("favoritesOnly with no favorite ids given matches nothing", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, favoritesOnly: true });
		expect(result).toHaveLength(0);
	});

	it("favoritesOnly keeps only rows in the given favorite id set", () => {
		const result = filterPokemon(rows, { ...EMPTY_FILTERS, favoritesOnly: true }, { favoriteIds: new Set([4, 151]) });
		expect(result.map((r) => r.name)).toEqual(["charmander", "mew"]);
	});

	it("favorite id set is ignored when favoritesOnly is false", () => {
		const result = filterPokemon(rows, EMPTY_FILTERS, { favoriteIds: new Set([4]) });
		expect(result).toHaveLength(6);
	});

	it("combines multiple filter axes with AND", () => {
		const result = filterPokemon(rows, {
			...EMPTY_FILTERS,
			types: ["fire"],
			statRanges: { hp: { min: 50, max: 255 } },
		});
		expect(result.map((r) => r.name)).toEqual(["charizard"]);
	});

	describe("regional-form rows", () => {
		const regionalRows: PokedexTableRow[] = [
			makeRow({ id: 19, dexNumber: 19, formLabel: null, generationId: 1, name: "rattata" }),
			makeRow({ id: 10091, dexNumber: 19, formLabel: "Alolan", generationId: 7, name: "rattata", types: ["dark", "normal"] }),
		];

		it("search by exact dex number matches every form sharing it", () => {
			const result = filterPokemon(regionalRows, { ...EMPTY_FILTERS, search: "19" });
			expect(result.map((r) => r.id)).toEqual([19, 10091]);
		});

		it("search by form label matches only the regional-form row", () => {
			const result = filterPokemon(regionalRows, { ...EMPTY_FILTERS, search: "alolan" });
			expect(result.map((r) => r.id)).toEqual([10091]);
		});

		it("generation filter hides a regional-form row by its OWN generation, not its dex number's", () => {
			// Gen 1 enabled, Gen 7 not — base Rattata (dex #019, a Gen 1 number)
			// stays visible; Alolan Rattata (also dex #019, but a Gen 7 form)
			// does not, since its generationId (7) isn't in the enabled list.
			const result = filterPokemon(regionalRows, { ...EMPTY_FILTERS, generations: [1] });
			expect(result.map((r) => r.id)).toEqual([19]);
		});

		it("generation filter shows the regional-form row once its own generation is enabled", () => {
			const result = filterPokemon(regionalRows, { ...EMPTY_FILTERS, generations: [7] });
			expect(result.map((r) => r.id)).toEqual([10091]);
		});
	});
});

describe("family search", () => {
	// evolutionChainId groups a species' whole evolution line (PokeAPI's
	// evolution chain), regional forms included: Alolan Raichu shares Pikachu's.
	const family: PokedexTableRow[] = [
		makeRow({ id: 25, name: "pikachu", types: ["electric"], evolutionChainId: 10 }),
		makeRow({ id: 26, name: "raichu", types: ["electric"], evolutionChainId: 10 }),
		makeRow({ id: 172, name: "pichu", types: ["electric"], evolutionChainId: 10 }),
		makeRegionalFormRow(makeRow({ id: 26, name: "raichu", types: ["electric", "psychic"], evolutionChainId: 10 }), { id: 10100, generationId: 7, formLabel: "Alolan" }),
		makeRow({ id: 1, name: "bulbasaur", evolutionChainId: 1 }),
		makeRow({ id: 132, name: "ditto", types: ["normal"], evolutionChainId: null }),
		makeRow({ id: 133, name: "dittoesque", types: ["normal"], evolutionChainId: null }),
	];
	const ids = (result: ActiveGenRow[]) => result.map((r) => r.id);

	it("adds every member of a matching row's evolution line", () => {
		const result = filterPokemon(family, { ...EMPTY_FILTERS, search: "pika", familySearch: true });
		expect(ids(result)).toEqual([25, 26, 172, 10100]);
	});

	it("matches by name only while family search is off", () => {
		const result = filterPokemon(family, { ...EMPTY_FILTERS, search: "pika" });
		expect(ids(result)).toEqual([25]);
	});

	it("expands a dex-number match too", () => {
		const result = filterPokemon(family, { ...EMPTY_FILTERS, search: "172", familySearch: true });
		expect(ids(result)).toEqual([25, 26, 172, 10100]);
	});

	it("never groups rows that have no evolution chain", () => {
		const result = filterPokemon(family, { ...EMPTY_FILTERS, search: "ditto", familySearch: true });
		expect(ids(result)).toEqual([132, 133]);
		const exact = filterPokemon(family, { ...EMPTY_FILTERS, search: "132", familySearch: true });
		expect(ids(exact)).toEqual([132]);
	});

	it("expands before the other filters narrow, so a filtered-out match still brings its family", () => {
		// Pikachu (Gen 1) is the only name match; the Gen 2 filter hides it but
		// keeps Pichu, its family member.
		const result = filterPokemon(family, { ...EMPTY_FILTERS, search: "pikachu", familySearch: true, generations: [2] });
		expect(ids(result)).toEqual([172]);
	});

	it("shows every row for an empty search", () => {
		const result = filterPokemon(family, { ...EMPTY_FILTERS, familySearch: true });
		expect(result).toHaveLength(family.length);
	});

	describe("with favourites only", () => {
		const favs = (...favoriteIds: number[]): FilterContext => ({ favoriteIds: new Set(favoriteIds) });
		const on = { ...EMPTY_FILTERS, familySearch: true, favoritesOnly: true };

		it("brings the whole evolution line of each favourite, even with an empty search", () => {
			expect(ids(filterPokemon(family, on, favs(25, 132)))).toEqual([25, 26, 172, 10100, 132]);
		});

		it("shows only the favourites while family search is off", () => {
			expect(ids(filterPokemon(family, { ...on, familySearch: false }, favs(25)))).toEqual([25]);
		});

		it("only brings the line of a favourite the search names", () => {
			expect(ids(filterPokemon(family, { ...on, search: "bulba" }, favs(25, 1)))).toEqual([1]);
		});

		it("still applies the other filters to the line members", () => {
			expect(ids(filterPokemon(family, { ...on, generations: [2] }, favs(25)))).toEqual([172]);
		});

		it("marks the members only a line brought in", () => {
			const scoped = scopeRowsToActiveGen(family, 9);
			const context = favs(25);
			expect([...familyOnlyIds(scoped, filterPokemonIn(scoped, on, context), on, context)]).toEqual([26, 172, 10100]);
		});
	});

	describe("familyOnlyIds", () => {
		const scoped = scopeRowsToActiveGen(family, 9);
		const only = (filters: Partial<typeof EMPTY_FILTERS>) => {
			const all = { ...EMPTY_FILTERS, ...filters };
			return [...familyOnlyIds(scoped, filterPokemonIn(scoped, all), all)];
		};

		it("names the shown rows that only an evolution line brought in", () => {
			expect(only({ search: "pika", familySearch: true })).toEqual([26, 172, 10100]);
		});

		it("is empty with family search off or no search", () => {
			expect(only({ search: "pika" })).toEqual([]);
			expect(only({ familySearch: true })).toEqual([]);
		});

		it("counts a near-miss match as a direct match", () => {
			expect(only({ search: "pikachoo", familySearch: true })).toEqual([26, 172, 10100]);
		});
	});
});

// Over the committed pack: the labels are what a search reads.
describe("searching a species with several forms", () => {
	const packRows = bundledPack.records("rows").map((r): PokedexTableRow => ({ ...r, encounterLocationsAllGens: [] }));
	const found = (search: string) => filterPokemon(packRows, { ...EMPTY_FILTERS, search }).map((r) => pokemonNameText(r));

	it("finds every form by the species' name, its default form by its own too", () => {
		expect(found("lycanroc")).toEqual(["Midday Lycanroc", "Midnight Lycanroc", "Dusk Lycanroc"]);
		expect(found("midday")).toEqual(["Midday Lycanroc"]);
		expect(found("rotom")).toEqual(["Rotom", "Heat Rotom", "Wash Rotom", "Frost Rotom", "Fan Rotom", "Mow Rotom"]);
	});

	it("reads a number as a dex number or part of a name, never as part of a form's label (10% Zygarde)", () => {
		expect(found("10")).toEqual(["Caterpie"]);
		expect(found("50")).toEqual(["Diglett", "Alolan Diglett"]);
		expect(found("2")).toEqual(["Ivysaur", "Porygon2"]);
		expect(found("10%")).toEqual(["10% Zygarde"]);
	});

	it("still finds them by a misspelt species name", () => {
		expect(found("lycanrok")).toEqual(["Midday Lycanroc", "Midnight Lycanroc", "Dusk Lycanroc"]);
	});
});

describe("typo tolerance", () => {
	const typoRows: PokedexTableRow[] = [
		makeRow({ id: 130, name: "gyarados", evolutionChainId: 64 }),
		makeRow({ id: 129, name: "magikarp", evolutionChainId: 64 }),
		makeRow({ id: 4, name: "charmander" }),
		makeRow({ id: 6, name: "charizard" }),
	];
	const ids = (result: ActiveGenRow[]) => result.map((r) => r.id);

	it("falls back to near-miss names when nothing matches exactly", () => {
		expect(ids(filterPokemon(typoRows, { ...EMPTY_FILTERS, search: "gyrados" }))).toEqual([130]);
	});

	it("adds no near-miss while any name matches exactly", () => {
		// "chari" is one letter from "charm" too, but Charizard matches exactly.
		expect(ids(filterPokemon(typoRows, { ...EMPTY_FILTERS, search: "chari" }))).toEqual([6]);
	});

	it("brings a near-miss's evolution line under family search", () => {
		expect(ids(filterPokemon(typoRows, { ...EMPTY_FILTERS, search: "gyrados", familySearch: true }))).toEqual([130, 129]);
	});
});

describe("filter groups", () => {
	// GROUP_MATCHES makes a group's predicate exist; this makes it narrow:
	// each group's sample selection alone keeps one sample row and drops the
	// other, so a predicate that matches everything (or nothing) fails here.
	it("every group's selection narrows the list", () => {
		for (const key of FILTER_GROUP_KEYS) {
			expect(filterPokemon(SAMPLE_ROWS, sampleFilters(key)), key).toHaveLength(1);
		}
	});
});
