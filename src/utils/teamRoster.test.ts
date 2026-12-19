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
// Butterfree's Special Attack rose from 80 to 90 in Gen 6; Gengar had Levitate
// through Gen 6 and Cursed Body from Gen 7.
const butterfree = makeRow({
	id: 12,
	name: "butterfree",
	pokemonName: "butterfree",
	statsAllGens: { current: { hp: 60, attack: 45, defense: 50, specialAttack: 90, specialDefense: 80, speed: 70 }, past: [{ throughGen: 5, values: { specialAttack: 80 } }] },
});
const gengar = makeRow({
	id: 94,
	name: "gengar",
	pokemonName: "gengar",
	abilitiesAllGens: { current: [{ slot: 1, name: "cursed-body", isHidden: false }], past: [{ throughGen: 6, slots: [{ slot: 1, name: "levitate", isHidden: false }] }] },
});
const rows: PokedexTableRow[] = [clefairy, rattata, { ...alolanRattata, typesAllGens: { current: ["dark", "normal"], past: [] } }, butterfree, gengar];
const rowsByName = indexRowsByPokemonName(rows);
const member = (name: string, generation: number | null) =>
	teamRoster({ members: [{ name, ability: null, item: null, moves: [] }], generation }, rowsByName)[0];

const roster = (members: string[], generation: number | null) =>
	teamRoster({ members: members.map((name) => ({ name, ability: null, item: null, moves: [] })), generation }, indexRowsByPokemonName(rows)).map((m) => [m.name, m.row?.id ?? null, m.types]);

describe("teamRoster", () => {
	it("types each member at the team's generation, never today's", () => {
		expect(roster(["clefairy"], 5)).toEqual([["clefairy", 35, ["normal"]]]);
		expect(roster(["clefairy"], 6)).toEqual([["clefairy", 35, ["fairy"]]]);
	});

	it("resolves each member's stats and abilities at the team's generation too", () => {
		expect([5, 6].map((generation) => member("butterfree", generation).stats?.specialAttack)).toEqual([80, 90]);
		expect([6, 7].map((generation) => member("gengar", generation).abilities?.map((a) => a.name))).toEqual([["levitate"], ["cursed-body"]]);
	});

	it("hands on the row without its every-generation values, so nothing resolves them at another generation", () => {
		const row = member("gengar", 6).row;
		expect(row?.id).toBe(94);
		expect(Object.keys(row ?? {}).filter((key) => key.endsWith("AllGens"))).toEqual([]);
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
		expect([member("butterfree", null).stats, member("gengar", null).abilities]).toEqual([null, null]);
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
