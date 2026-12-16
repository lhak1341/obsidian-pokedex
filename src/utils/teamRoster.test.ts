import { describe, expect, it } from "vitest";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import type { PokedexTableRow } from "../data/types";
import { indexRowsByPokemonName, teamRoster, pickerRowEnd } from "./teamRoster";

const clefairy = makeRow({
	id: 35,
	name: "clefairy",
	pokemonName: "clefairy",
	typesAllGens: { current: ["fairy"], past: [{ throughGen: 5, types: ["normal"] }] },
});
const rattata = makeRow({ id: 19, name: "rattata", pokemonName: "rattata", types: ["normal"] });
const alolanRattata = makeRegionalFormRow(rattata, { id: 10091, generationId: 7, formLabel: "Alolan", pokemonName: "rattata-alola" });
const rows: PokedexTableRow[] = [clefairy, rattata, { ...alolanRattata, typesAllGens: { current: ["dark", "normal"], past: [] } }];

const roster = (members: string[], generation: number | null) =>
	teamRoster({ members: members.map((name) => ({ name, ability: null, item: null, moves: [] })), generation }, indexRowsByPokemonName(rows)).map((m) => [m.name, m.row?.id ?? null, m.types]);

describe("teamRoster", () => {
	it("types each member at the team's generation, never today's", () => {
		expect(roster(["clefairy"], 5)).toEqual([["clefairy", 35, ["normal"]]]);
		expect(roster(["clefairy"], 6)).toEqual([["clefairy", 35, ["fairy"]]]);
	});

	it("finds a regional form by its own PokeAPI name", () => {
		expect(roster(["rattata", "rattata-alola"], 7)).toEqual([
			["rattata", 19, ["normal"]],
			["rattata-alola", 10091, ["dark", "normal"]],
		]);
	});

	it("keeps a duplicate in each of its slots", () => {
		expect(roster(["rattata", "rattata"], 1).map(([, id]) => id)).toEqual([19, 19]);
	});

	it("shows no typing on a team without a generation, rather than guessing one", () => {
		expect(roster(["clefairy"], null)).toEqual([["clefairy", 35, null]]);
	});

	it("keeps a member no row answers, by the name written", () => {
		expect(roster(["pikachuu"], 1)).toEqual([["pikachuu", null, null]]);
	});
});

describe("pickerRowEnd", () => {
	// Six cards, three across: a first-row member's picker opens under the first
	// row, not under the whole roster.
	it("ends the member's own row", () => {
		expect([0, 1, 2].map((slot) => pickerRowEnd(slot, 3, 6))).toEqual([2, 2, 2]);
		expect([3, 4, 5].map((slot) => pickerRowEnd(slot, 3, 6))).toEqual([5, 5, 5]);
	});

	it("counts free places, and stops at the last cell of a short last row", () => {
		// Four members and two free places, two across.
		expect(pickerRowEnd(3, 2, 6)).toBe(3);
		expect(pickerRowEnd(4, 3, 5)).toBe(4);
		expect(pickerRowEnd(0, 1, 6)).toBe(0);
	});
});
