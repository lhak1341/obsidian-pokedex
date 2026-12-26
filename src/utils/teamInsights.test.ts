import { describe, expect, it } from "vitest";
import { makeRow } from "../data/__fixtures__/rows";
import type { MoveDetail, PokedexTableRow, StatBlock } from "../data/types";
import { analyseTeam } from "./teamAnalysis";
import { attackSplit, coverageNotes, hardToHit, safeSwitchIns, speedAndBulk, suggestChanges, suggestionPool, teamRoles } from "./teamInsights";
import { indexRowsByPokemonName, teamRoster } from "./teamRoster";

const stats = (hp: number, attack: number, defense: number, specialAttack: number, specialDefense: number, speed: number): StatBlock => ({
	hp, attack, defense, specialAttack, specialDefense, speed,
});
const pokemon = (id: number, name: string, types: string[], base: StatBlock, extra: Partial<PokedexTableRow> = {}, abilities = ["a", "b"]) =>
	makeRow({ id, name, pokemonName: name, types, stats: base, abilities, isFinalStage: true, ...extra });

const charizard = pokemon(6, "charizard", ["fire", "flying"], stats(78, 84, 78, 109, 85, 100));
const gyarados = pokemon(130, "gyarados", ["water", "flying"], stats(95, 125, 79, 60, 100, 81));
const steelix = pokemon(208, "steelix", ["steel", "ground"], stats(75, 85, 200, 55, 65, 30));
const swampert = pokemon(260, "swampert", ["water", "ground"], stats(100, 110, 90, 85, 90, 60));
const spiritomb = pokemon(442, "spiritomb", ["ghost", "dark"], stats(50, 92, 108, 92, 108, 35));
const lucario = pokemon(448, "lucario", ["fighting", "steel"], stats(70, 110, 70, 115, 70, 90));
const bronzong = pokemon(437, "bronzong", ["steel", "psychic"], stats(67, 89, 116, 79, 116, 33), {}, ["levitate"]);
const onix = pokemon(95, "onix", ["rock", "ground"], stats(35, 45, 160, 30, 45, 70), { isFinalStage: false });
const dialga = pokemon(483, "dialga", ["steel", "dragon"], stats(100, 120, 120, 150, 100, 90), { rarity: "legendary" });
const excadrill = pokemon(530, "excadrill", ["ground", "steel"], stats(110, 135, 60, 50, 65, 88));
const rows = [charizard, gyarados, steelix, swampert, spiritomb, lucario, bronzong, onix, dialga, excadrill];

const move = (type: string, category: MoveDetail["category"], power: number | null, accuracy: number | null = 100): MoveDetail => ({
	type, category, power, accuracy, pp: 10, pastValues: [], description: null,
});
const MOVES = new Map<string, MoveDetail>([
	["flamethrower", move("fire", "special", 90)],
	["air-slash", move("flying", "special", 75, 95)],
	["earthquake", move("ground", "physical", 100)],
	["rock-smash", move("fighting", "physical", 40)],
	["bullet-seed", move("grass", "physical", 25)],
	["stone-edge", move("rock", "physical", 100, 80)],
	["waterfall", move("water", "physical", 80)],
	["surf", move("water", "special", 90)],
	["bite", move("dark", "physical", 60)],
	["shadow-ball", move("ghost", "special", 80)],
	["seismic-toss", move("fighting", "physical", null)],
	["u-turn", move("bug", "physical", 70)],
	["stealth-rock", move("rock", "status", null)],
	["roost", move("flying", "status", null)],
	["defog", move("flying", "status", null)],
	["dragon-dance", move("dragon", "status", null)],
]);

function detailsOf(name: string): MoveDetail {
	const detail = MOVES.get(name);
	if (!detail) throw new Error(`no details for ${name}`);
	return detail;
}

function analyse(members: Record<string, string[]>, generation: number, from: readonly PokedexTableRow[]) {
	const note = { members: Object.entries(members).map(([name, moves]) => ({ name, moves, ability: null, item: null })), generation, game: null };
	return analyseTeam(note, teamRoster(note, indexRowsByPokemonName(from)), { detailsOf, canLearn: () => true });
}
const team = (members: Record<string, string[]>, generation = 4) => analyse(members, generation, rows);
const read = (members: Record<string, string[]>, generation = 4) => {
	const view = team(members, generation);
	if (!view.analysis) throw new Error("the team has no analysis");
	return { members: view.members, defence: view.analysis.defence, coverage: view.analysis.coverage };
};

describe("coverage strength", () => {
	const hits = (members: Record<string, string[]>, type: string) => read(members).coverage.find((r) => r.type === type);

	it("is power times accuracy, STAB and average hits", () => {
		expect(hits({ charizard: ["flamethrower"] }, "grass")?.hits).toEqual([{ slot: 0, move: "Flamethrower", strength: 135 }]);
		expect(hits({ charizard: ["stone-edge"] }, "fire")?.hits[0].strength).toBe(80);
		expect(hits({ charizard: ["bullet-seed"] }, "water")?.hits[0].strength).toBe(75);
		expect(hits({ charizard: [] }, "grass")?.hits).toEqual([{ slot: 0, move: null, strength: null }]);
	});

	it("names each member's strongest move at the best multiplier, strongest member first", () => {
		const row = hits({ gyarados: ["waterfall", "surf", "bite"], charizard: ["surf"], swampert: ["surf", "waterfall"] }, "fire");
		expect(row?.hits.map((h) => [h.slot, h.move, h.strength])).toEqual([[0, "Surf", 135], [2, "Surf", 135], [1, "Surf", 90]]);
	});

	it("marks a weak hit and a lone one, and sums both up", () => {
		const { coverage } = read({ charizard: ["rock-smash"], gyarados: ["waterfall"] });
		expect(coverage.find((r) => r.type === "normal")?.onlyWeak).toBe(true);
		expect(coverage.find((r) => r.type === "fire")?.oneHitter).toBe(true);
		// Rock Smash hits Rock too, so Waterfall has a backup there.
		expect(coverageNotes(coverage)).toEqual(["Only a weak hit on Normal, Ice, Dark, Steel", "Only one member hits Fire, Ground"]);
	});
});

describe("attackSplit", () => {
	it("counts attacks by category, not status or fixed damage, and says when lopsided", () => {
		const { members } = read({ swampert: ["earthquake", "stone-edge", "waterfall", "seismic-toss"], gyarados: ["bite", "dragon-dance"] });
		const split = attackSplit(members, 4);
		expect([split.physical, split.special]).toEqual([4, 0]);
		expect(split.note?.startsWith("Mostly physical")).toBe(true);
	});

	it("goes by the move's type through Gen 3", () => {
		const { members } = read({ gyarados: ["waterfall", "bite", "shadow-ball"] }, 3);
		const split = attackSplit(members, 3);
		expect([split.physical, split.special]).toEqual([1, 2]);
	});

	it("names a move on the clearly lower stat, unless it has a role", () => {
		const { members } = read({ gyarados: ["surf", "waterfall"], charizard: ["earthquake", "u-turn"] });
		expect(attackSplit(members, 4).mismatches).toEqual([
			{ slot: 0, move: "Surf", category: "special", uses: 60, other: 125 },
			{ slot: 1, move: "Earthquake", category: "physical", uses: 84, other: 109 },
		]);
	});
});

describe("attackSplit in Gen 1", () => {
	it("judges no move against an attacking stat, since the one Special stat isn't kept", () => {
		expect(attackSplit(read({ gyarados: ["surf"] }, 2).members, 2).mismatches.length).toBe(1);
		expect(attackSplit(read({ gyarados: ["surf"] }, 1).members, 1).mismatches).toEqual([]);
	});
});

describe("teamRoles", () => {
	it("says who plays each role and names the missing ones", () => {
		const { members } = read({ steelix: ["stealth-rock"], charizard: ["roost", "defog"], gyarados: [] });
		const roles = teamRoles(members, 4);
		expect(roles.rows.find((r) => r.key === "hazard")?.by).toEqual([{ slot: 0, moves: ["Stealth Rock"] }]);
		expect(roles.note).toBe("No hazard removal, status, stat boosts, pivoting or priority");
		expect(roles.withoutMoves).toEqual([2]);
		expect(teamRoles(members, 6).note?.includes("hazard removal")).toBe(false);
	});

	it("claims nothing is missing from a team with no moves set", () => {
		expect(teamRoles(read({ steelix: [] }).members, 4).note).toBeNull();
	});
});

describe("safeSwitchIns", () => {
	it("gives each weakness, worst first, the teammates that take it, safest first", () => {
		const { members, defence } = read({ charizard: [], steelix: [], swampert: [] });
		const { rows: switches, note } = safeSwitchIns(members, defence);
		expect(switches[0].weaknesses).toEqual([
			{ type: "rock", multiplier: 4, teammates: [1, 2] },
			{ type: "water", multiplier: 2, teammates: [] },
			{ type: "electric", multiplier: 2, teammates: [1, 2] },
		]);
		expect(note).toBe("No safe switch-in to Water");
	});

	it("has nothing to say of a single member", () => {
		const { members, defence } = read({ charizard: [] });
		expect(safeSwitchIns(members, defence)).toEqual({ rows: [], note: null });
	});
});

describe("speedAndBulk", () => {
	it("orders by speed and reads HP with each defence", () => {
		const { rows: order, slow } = speedAndBulk(read({ steelix: [], charizard: [] }).members, 4);
		expect(order).toEqual([
			{ slot: 1, speed: 100, physicalBulk: 78, specialBulk: 81 },
			{ slot: 0, speed: 30, physicalBulk: 122, specialBulk: 70 },
		]);
		expect(slow).toBe(1);
	});
});

describe("hardToHit", () => {
	it("lists the fully evolved Pokémon no member hits super-effectively, hardest first", () => {
		const { members } = read({ charizard: ["earthquake"] });
		const result = hardToHit(members, rows, 4);
		// Excadrill is Gen 5 and Onix not fully evolved. Bronzong's one ability is Levitate.
		expect(result?.checked).toBe(8);
		expect(result?.rows.map((r) => [r.row.name, r.best])).toEqual([["gyarados", 0], ["charizard", 0], ["bronzong", 0], ["swampert", 1]]);
	});

	it("names apart the ones with no weakness at all", () => {
		const { members } = read({ charizard: ["earthquake"] });
		expect(hardToHit(members, rows, 4)?.noWeakness.map((r) => r.name)).toEqual(["spiritomb"]);
		// Fairy is its weakness from Gen 6.
		expect(hardToHit(members, rows, 6)?.noWeakness).toEqual([]);
	});

	it("is null when nothing attacks", () => {
		expect(hardToHit(read({ charizard: ["roost"] }).members, rows, 4)).toBeNull();
	});
});

describe("suggestionPool", () => {
	it("offers the rows' generations up to the team's, in order", () => {
		expect(suggestionPool([dialga, gyarados, steelix, excadrill, charizard], 4, []).generations).toEqual([1, 2, 4]);
	});

	it("keeps every row with none picked, else only the picked generations'", () => {
		expect(suggestionPool(rows, 4, [])).toEqual({ generations: [1, 2, 3, 4], rows, narrowed: false });
		const pool = suggestionPool(rows, 4, [3, 2]);
		expect(pool.rows.map((r) => r.name)).toEqual(["steelix", "swampert"]);
		expect(pool.narrowed).toBe(true);
	});

	it("ignores a pick later than the team's generation", () => {
		expect(suggestionPool(rows, 4, [5])).toEqual({ generations: [1, 2, 3, 4], rows, narrowed: false });
		expect(suggestionPool(rows, 4, [5, 3]).rows.map((r) => r.name)).toEqual(["swampert"]);
	});

	it("takes a regional form by the generation it appeared in", () => {
		const alolan = pokemon(10091, "muk-alola", ["poison", "dark"], stats(105, 105, 75, 65, 100, 50), { dexNumber: 89, generationId: 7 });
		expect(suggestionPool([charizard, alolan], 7, [1]).rows).toEqual([charizard]);
		expect(suggestionPool([charizard, alolan], 7, [7]).rows).toEqual([alolan]);
	});
});

describe("suggestChanges", () => {
	const suggest = (members: Record<string, string[]>, places: number, pool = rows, generation = 4) => {
		const { members: states, defence } = read(members, generation);
		return suggestChanges(states, defence, pool, generation, places);
	};

	it("adds to a team with room: no later, unevolved, rare or repeated Pokémon", () => {
		const found = suggest({ charizard: [], gyarados: [] }, 6);
		expect(found.length).toBeGreaterThan(0);
		expect(found.every((s) => s.replaces === null && s.loses.length === 0)).toBe(true);
		const names = found.map((s) => s.row.name);
		expect(names.filter((n) => ["excadrill", "onix", "dialga", "charizard", "gyarados"].includes(n))).toEqual([]);
		// One resist can't outvote two weak members, so Rock and Electric stay shared.
		expect(found[0].fixes[0]?.startsWith("Nothing resists")).toBe(true);
	});

	it("offers a legendary only to a team that has one", () => {
		const mewtwo = pokemon(150, "mewtwo", ["psychic"], stats(106, 110, 90, 154, 90, 130), { rarity: "legendary" });
		expect(suggest({ charizard: [], gyarados: [] }, 6, [dialga])).toEqual([]);
		const rare = [...rows, mewtwo];
		const view = analyse({ mewtwo: [], charizard: [], gyarados: [] }, 4, rare);
		expect(suggestChanges(view.members, view.analysis?.defence ?? [], [dialga], 4, 6).map((s) => s.row.name)).toEqual(["dialga"]);
	});

	describe("reads the gaps the analysis shows", () => {
		const lines = (members: Record<string, string[]>, places: number, pool = rows) => suggest(members, places, pool).flatMap((s) => [...s.fixes, ...s.adds]);
		const onOffence = (line: string) => line.startsWith("No super-effective hit");

		it("judges no offence while every member's moves are unknown", () => {
			const found = lines({ charizard: ["zzqqxx"], gyarados: ["zzqqxx"] }, 6);
			expect(found.length).toBeGreaterThan(0);
			expect(found.filter(onOffence)).toEqual([]);
		});

		it("nor beside a member with only status moves, since the unknown one may attack", () => {
			const found = lines({ charizard: ["roost"], gyarados: ["zzqqxx"] }, 6);
			expect(found.length).toBeGreaterThan(0);
			expect(found.filter(onOffence)).toEqual([]);
		});

		it("offers attackers to a team known to have no damaging move", () => {
			expect(lines({ charizard: ["roost"], gyarados: ["dragon-dance"] }, 6).some(onOffence)).toBe(true);
		});

		it("closes a weakness two members share, not one as many teammates resist", () => {
			const shared = (found: string[]) => found.filter((line) => line.startsWith("Shared weakness"));
			expect(shared(lines({ charizard: [], gyarados: [] }, 2, [steelix]))).toEqual(["Shared weakness to Electric, Rock"]);
			// Steelix and Swampert take Rock and Electric for the two weak to them.
			expect(shared(lines({ charizard: [], gyarados: [], steelix: [], swampert: [] }, 4, [spiritomb]))).toEqual(["Shared weakness to Water"]);
		});
	});

	it("replaces a member of a full team, never one with much better stats", () => {
		const found = suggest({ charizard: [], gyarados: [] }, 2);
		expect(found.length).toBeGreaterThan(0);
		expect(found.every((s) => s.replaces !== null)).toBe(true);
		const frail = pokemon(208, "steelix", ["steel", "ground"], stats(50, 50, 50, 50, 50, 50));
		expect(suggest({ charizard: [], gyarados: [] }, 2, [frail])).toEqual([]);
	});

	it("leaves alone a member that alone plays roles worth more than the gaps", () => {
		const from = (moves: string[]) => suggest({ charizard: moves, gyarados: moves.length > 0 ? ["waterfall"] : [] }, 2, [steelix]).map((s) => s.replaces);
		expect(from([]).length).toBe(1);
		expect(from(["roost", "stealth-rock", "defog", "dragon-dance", "u-turn", "flamethrower"])).not.toContain(0);
	});
});
