import { describe, expect, it } from "vitest";
import type { PokedexTableRow } from "../data/types";
import { getAdjacentDexEntries } from "./dexNav";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";

// The ids prev and next land on.
function around(rows: PokedexTableRow[], dexNumber: number, formLabel: string | null = null) {
	const { prev, next } = getAdjacentDexEntries(rows, { dexNumber, formLabel });
	return [prev?.id ?? null, next?.id ?? null];
}

describe("getAdjacentDexEntries", () => {
	const alolanRattata = makeRegionalFormRow(makeRow({ id: 19, name: "rattata" }), { id: 10091, formLabel: "Alolan", generationId: 7 });
	const alolanRaticate = makeRegionalFormRow(makeRow({ id: 20, name: "raticate" }), { id: 10092, formLabel: "Alolan", generationId: 7 });
	const rows: PokedexTableRow[] = [
		makeRow({ id: 4, name: "charmander" }),
		makeRow({ id: 5, name: "charmeleon" }),
		makeRow({ id: 6, name: "charizard" }),
		// Before its default row, so landing there can't come from the order.
		alolanRattata,
		makeRow({ id: 19, name: "rattata" }),
	];

	it("returns the neighbours' own rows", () => {
		expect(getAdjacentDexEntries(rows, rows[1])).toEqual({ prev: rows[0], next: rows[2] });
	});

	it("returns null past either end of the rows", () => {
		expect(around(rows, 4)).toEqual([null, 5]);
		expect(around(rows, 19)).toEqual([6, null]);
	});

	it("lands on a species' default row, not its form's, from a default row", () => {
		expect(around(rows, 6)).toEqual([5, 19]);
	});

	it("places a Pokémon with no row on by its dex number", () => {
		expect(around(rows, 10)).toEqual([6, 19]);
		expect(around(rows, 999)).toEqual([19, null]);
	});

	it("returns nulls when no row is on", () => {
		expect(around([], 5)).toEqual([null, null]);
	});

	// Gen 1 off: the Alolan rows stay on without their default rows.
	const withoutGen1: PokedexTableRow[] = [alolanRattata, alolanRaticate, makeRow({ id: 152, name: "chikorita" })];

	it("steps between forms whose default rows are off, and back onto them", () => {
		expect(around(withoutGen1, 19, "Alolan")).toEqual([null, 10092]);
		expect(around(withoutGen1, 20, "Alolan")).toEqual([10091, 152]);
		expect(around(withoutGen1, 152)).toEqual([10092, null]);
	});

	it("lands on the lowest id when several forms are on without their default row", () => {
		const breeds = [10252, 10250, 10251].map((id) =>
			makeRegionalFormRow(makeRow({ id: 128, name: "tauros" }), { id, formLabel: `Breed ${id}`, generationId: 9 }));
		expect(around(breeds, 194)).toEqual([10250, null]);
	});

	const hisuiRows: PokedexTableRow[] = [
		makeRow({ id: 58, name: "growlithe" }),
		makeRegionalFormRow(makeRow({ id: 58, name: "growlithe" }), { id: 10229, formLabel: "Hisuian", generationId: 8 }),
		makeRow({ id: 59, name: "arcanine" }),
		makeRegionalFormRow(makeRow({ id: 59, name: "arcanine" }), { id: 10230, formLabel: "Hisuian", generationId: 8 }),
		makeRow({ id: 60, name: "poliwag" }),
	];

	it("stays on the same form where the neighbour has it, else lands on its default row", () => {
		expect(around(hisuiRows, 58, "Hisuian")).toEqual([null, 10230]);
		expect(around(hisuiRows, 59, "Hisuian")).toEqual([10229, 60]);
		expect(around(hisuiRows, 58)).toEqual([null, 59]);
	});

	// A default form can carry a label of its own ("Normal Deoxys").
	it("steps onto a named default form, and off it and its siblings", () => {
		const namedDefaults: PokedexTableRow[] = [
			makeRow({ id: 385, name: "jirachi" }),
			makeRow({ id: 386, name: "deoxys", formLabel: "Normal" }),
			makeRegionalFormRow(makeRow({ id: 386, name: "deoxys" }), { id: 10001, formLabel: "Attack", generationId: 3 }),
			makeRow({ id: 387, name: "turtwig" }),
		];
		expect(around(namedDefaults, 385)).toEqual([null, 386]);
		expect(around(namedDefaults, 386, "Normal")).toEqual([385, 387]);
		expect(around(namedDefaults, 386, "Attack")).toEqual([385, 387]);
	});
});
