import { describe, expect, it } from "vitest";
import { GENERATIONS } from "../data/constants";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import type { PokedexTableRow } from "../data/types";
import { scopeRowsToActiveGen } from "./activeGenScope";
import { analyseTeam, formatMultiplier } from "./teamAnalysis";
import { indexRowsByPokemonName } from "./teamRoster";

// Rows as the browse load stores them: every generation's typing, dated the
// way PokeAPI dates it (past_types' generation is the last one it applied).
const charizard = makeRow({ id: 6, name: "charizard", pokemonName: "charizard", types: ["fire", "flying"] });

const alakazam = makeRow({ id: 65, name: "alakazam", pokemonName: "alakazam", types: ["psychic"] });
// Electric until Gold/Silver made it Electric/Steel.
const magnemite = makeRow({
	id: 81,
	name: "magnemite",
	pokemonName: "magnemite",
	typesAllGens: { current: ["electric", "steel"], past: [{ throughGen: 1, types: ["electric"] }] },
});
// Normal until X/Y made it Fairy.
const clefairy = makeRow({
	id: 35,
	name: "clefairy",
	pokemonName: "clefairy",
	typesAllGens: { current: ["fairy"], past: [{ throughGen: 5, types: ["normal"] }] },
});
const lucario = makeRow({ id: 448, name: "lucario", pokemonName: "lucario", types: ["fighting", "steel"] });
const rattata = makeRow({ id: 19, name: "rattata", pokemonName: "rattata", types: ["normal"] });
const alolanRattata = {
	...makeRegionalFormRow(rattata, { id: 10091, generationId: 7, formLabel: "Alolan", pokemonName: "rattata-alola" }),
	typesAllGens: { current: ["dark", "normal"], past: [] },
};
const jynx = makeRow({ id: 124, name: "jynx", pokemonName: "jynx", types: ["ice", "psychic"] });
// A Gen 9 team with no shared weakness, no unresisted type and a
// super-effective hit on every type (found by searching the chart).
const balanced: PokedexTableRow[] = [
	makeRow({ id: 286, name: "breloom", pokemonName: "breloom", types: ["grass", "fighting"] }),
	makeRow({
		id: 303,
		name: "mawile",
		pokemonName: "mawile",
		typesAllGens: { current: ["steel", "fairy"], past: [{ throughGen: 5, types: ["steel"] }] },
	}),
	makeRow({ id: 260, name: "swampert", pokemonName: "swampert", types: ["water", "ground"] }),
	makeRow({ id: 319, name: "sharpedo", pokemonName: "sharpedo", types: ["water", "dark"] }),
	makeRow({ id: 145, name: "zapdos", pokemonName: "zapdos", types: ["electric", "flying"] }),
	makeRow({ id: 637, name: "volcarona", pokemonName: "volcarona", types: ["bug", "fire"] }),
];

const rows: PokedexTableRow[] = [charizard, alakazam, magnemite, clefairy, lucario, rattata, alolanRattata, jynx, ...balanced];
const balancedTeam = balanced.map((r) => r.pokemonName);
const ALL_GENERATIONS = GENERATIONS.map((g) => g.id);
const analyse = (
	members: string[],
	generation: number | null,
	from: readonly PokedexTableRow[] = rows,
	enabledGenerations: readonly number[] = ALL_GENERATIONS,
) => analyseTeam({ members, generation }, { rows: indexRowsByPokemonName(from), enabledGenerations });

// One member's multiplier against an attacking type, from the defence table.
function defence(members: string[], generation: number, attacking: string, slot = 0): number | null {
	const row = analyse(members, generation).analysis?.defence.find((r) => r.type === attacking);
	if (!row) throw new Error(`no ${attacking} row at Gen ${generation}`);
	return row.multipliers[slot] ?? null;
}

describe("analyseTeam: defence", () => {
	it("multiplies across a dual type, and any 0 makes it 0", () => {
		expect(defence(["charizard"], 9, "rock")).toBe(4);
		expect(defence(["charizard"], 9, "grass")).toBe(0.25);
		expect(defence(["charizard"], 9, "water")).toBe(2);
		expect(defence(["charizard"], 9, "fire")).toBe(0.5);
		expect(defence(["charizard"], 9, "normal")).toBe(1);
		// Fire is weak to Ground, Flying is immune: 0, not 2 x 0 shown as 2.
		expect(defence(["charizard"], 9, "ground")).toBe(0);
	});
});

describe("analyseTeam: the team's generation", () => {
	it("has one row per attacking type of the generation", () => {
		const types = (generation: number) => analyse(["charizard"], generation).analysis?.defence.map((r) => r.type);
		expect(types(1)?.length).toBe(15);
		expect(types(1)?.includes("dark")).toBe(false);
		expect(types(2)?.length).toBe(17);
		expect(types(5)?.includes("fairy")).toBe(false);
		expect(types(6)?.length).toBe(18);
	});

	it("uses each era's chart", () => {
		// Gen 1's Ghost did nothing to Psychic; from Gen 2 it is super effective.
		expect(defence(["alakazam"], 1, "ghost")).toBe(0);
		expect(defence(["alakazam"], 2, "ghost")).toBe(2);
		// Steel resisted Dark through Gen 5.
		expect(defence(["lucario"], 5, "dark")).toBe(0.25);
		expect(defence(["lucario"], 6, "dark")).toBe(0.5);
	});

	it("types each member at the team's generation", () => {
		expect(defence(["magnemite"], 1, "ground")).toBe(2);
		expect(defence(["magnemite"], 2, "ground")).toBe(4);
		expect(defence(["clefairy"], 5, "fighting")).toBe(2);
		expect(defence(["clefairy"], 6, "fighting")).toBe(0.5);
		expect(defence(["clefairy"], 6, "dragon")).toBe(0);
	});

	it("draws no analysis on a team without a generation", () => {
		expect(analyse(["charizard"], null).analysis).toBe(null);
	});
});

describe("analyseTeam: who counts", () => {
	const counts = (members: string[], generation: number, attacking: string) => {
		const row = analyse(members, generation).analysis?.defence.find((r) => r.type === attacking);
		return row ? [row.weak, row.resist, row.immune] : null;
	};

	it("counts members, never sums, and a duplicate once per slot", () => {
		expect(counts(["charizard", "charizard", "alakazam"], 9, "rock")).toEqual([2, 0, 0]);
		expect(counts(["charizard", "alakazam"], 9, "ground")).toEqual([0, 0, 1]);
		expect(counts(["charizard", "alakazam"], 9, "fighting")).toEqual([0, 2, 0]);
	});

	it("analyses a short team as its length, with no warning", () => {
		const view = analyse(["charizard"], 9);
		expect(view.warnings).toEqual([]);
		expect(view.members.map((m) => m.uncounted)).toEqual([null]);
	});

	it("leaves out a member from a later generation, and says how many counted", () => {
		const view = analyse(["charizard", "rattata-alola", "lucario", "rattata"], 4);
		expect(view.members.map((m) => m.uncounted)).toEqual([null, "later-generation", null, null]);
		expect(view.warnings).toEqual(["3 of 4 members counted"]);
		// Alolan Rattata (Dark/Normal) would resist Ghost; it isn't counted.
		expect(counts(["charizard", "rattata-alola", "lucario", "rattata"], 4, "ghost")).toEqual([0, 1, 1]);
		// Its column still shows its own typing's multiplier.
		expect(defence(["charizard", "rattata-alola"], 4, "fighting", 1)).toBe(4);
	});

	it("draws no analysis with no member counted, but still says so", () => {
		expect(analyse([], 9)).toEqual({ members: [], warnings: [], analysis: null });
		const view = analyse(["rattata-alola"], 1);
		expect(view.warnings).toEqual(["0 of 1 members counted"]);
		expect(view.analysis).toBe(null);
	});

	it("counts every member past six", () => {
		const view = analyse(["charizard", "charizard", "charizard", "charizard", "charizard", "charizard", "charizard"], 9);
		expect(view.warnings).toEqual([]);
		expect(view.analysis?.defence.find((r) => r.type === "rock")?.weak).toBe(7);
	});

	it("leaves out a member that hasn't loaded", () => {
		// Pikachu is a real Gen 1 Pokémon, its generation on, and no row for it.
		const view = analyse(["charizard", "pikachu"], 9);
		expect(view.members.map((m) => m.uncounted)).toEqual([null, "not-loaded"]);
		expect(view.warnings).toEqual(["1 of 2 members counted"]);
		expect(defence(["charizard", "pikachu"], 9, "rock", 1)).toBe(null);
	});
});

// Why a member has no row, told apart offline from the Pokémon names table
// (#63): misspelt, its generation turned off, or not loaded.
describe("analyseTeam: members that can't be shown", () => {
	const reasons = (view: ReturnType<typeof analyse>) =>
		view.members.map((m) => ({ uncounted: m.uncounted, suggestion: m.suggestion, generation: m.memberGeneration }));

	it("names a misspelt member unknown, with the closest name", () => {
		const view = analyse(["charizard", "pikachuu", "gyrados", "rattata-alolan"], 9);
		expect(reasons(view).slice(1)).toEqual([
			{ uncounted: "unknown", suggestion: "pikachu", generation: null },
			{ uncounted: "unknown", suggestion: "gyarados", generation: null },
			{ uncounted: "unknown", suggestion: "rattata-alola", generation: null },
		]);
		expect(view.warnings).toEqual(["1 of 4 members counted"]);
	});

	it("prefers the closest name nearest in length to what was written", () => {
		// "meoth" is one typo from Meowth and inside Venomoth; "pidgeo" inside
		// both Pidgeot and Pidgeotto: the typo, not the longer completion.
		expect(analyse(["meoth", "pidgeo"], 9).members.map((m) => m.suggestion)).toEqual(["meowth", "pidgeot"]);
	});

	it("suggests nothing when no name is close", () => {
		expect(analyse(["qqqqqqqqqq", "xyz"], 9).members.map((m) => [m.uncounted, m.suggestion])).toEqual([
			["unknown", null],
			["unknown", null],
		]);
	});

	it("names a member whose generation is turned off, by its own generation", () => {
		// Gens 1-3 on: Garchomp is Gen 4, and Alolan Rattata Gen 7 though Rattata is #19.
		const view = analyse(["charizard", "garchomp", "rattata-alola"], 3, [charizard], [1, 2, 3]);
		expect(reasons(view)).toEqual([
			{ uncounted: null, suggestion: null, generation: 1 },
			{ uncounted: "generation-off", suggestion: null, generation: 4 },
			{ uncounted: "generation-off", suggestion: null, generation: 7 },
		]);
		expect(view.warnings).toEqual(["1 of 3 members counted"]);
	});

	it("treats no enabled generations as all of them, as the browse scope does", () => {
		expect(analyse(["garchomp"], 9, [], []).members[0]?.uncounted).toBe("not-loaded");
	});

	it("leaves all three out of every count", () => {
		const view = analyse(["charizard", "charizard", "pikachuu", "garchomp", "pikachu"], 9, [charizard], [1, 2, 3, 5, 6, 7, 8, 9]);
		expect(view.members.map((m) => m.uncounted)).toEqual([null, null, "unknown", "generation-off", "not-loaded"]);
		expect(view.warnings).toEqual(["2 of 5 members counted"]);
		const rock = view.analysis?.defence.find((r) => r.type === "rock");
		expect([rock?.weak, rock?.multipliers]).toEqual([2, [4, 4, null, null, null]]);
		expect(view.analysis?.coverage.find((r) => r.type === "grass")?.bestSlots).toEqual([0, 1]);
	});
});

describe("analyseTeam: defence flags", () => {
	const flags = (members: string[], attacking: string) => {
		const row = analyse(members, 9).analysis?.defence.find((r) => r.type === attacking);
		return row ? { shared: row.sharedWeakness, unresisted: row.unresisted } : null;
	};

	it("calls a weakness shared only when two or more are weak and they outnumber resist plus immune", () => {
		// Rock: Charizard 4x, Lucario 1/4x.
		expect(flags(["charizard"], "rock")?.shared).toBe(false);
		expect(flags(["charizard", "charizard"], "rock")?.shared).toBe(true);
		expect(flags(["charizard", "charizard", "lucario", "lucario"], "rock")?.shared).toBe(false);
		expect(flags(["charizard", "charizard", "charizard", "lucario", "lucario"], "rock")?.shared).toBe(true);
	});

	it("calls a type unresisted when no member resists it or is immune", () => {
		expect(flags(["charizard"], "rock")?.unresisted).toBe(true);
		expect(flags(["charizard"], "fire")?.unresisted).toBe(false);
		expect(flags(["charizard"], "ground")?.unresisted).toBe(false);
	});
});

describe("analyseTeam: STAB coverage", () => {
	const coverage = (members: string[], generation: number, defending: string) => {
		const row = analyse(members, generation).analysis?.coverage.find((r) => r.type === defending);
		return row ? { best: row.best, slots: row.bestSlots, noSuperEffective: row.noSuperEffective, walled: row.walled } : null;
	};

	it("gives the best multiplier from the members' own types, and who gets it", () => {
		expect(coverage(["alakazam", "charizard"], 9, "grass")).toEqual({ best: 2, slots: [1], noSuperEffective: false, walled: false });
		expect(coverage(["charizard", "charizard"], 9, "grass")?.slots).toEqual([0, 1]);
	});

	it("flags no super-effective hit, and walled when every one is 1/2x or 0x", () => {
		expect(coverage(["charizard"], 9, "water")).toEqual({ best: 1, slots: [0], noSuperEffective: true, walled: false });
		expect(coverage(["charizard"], 9, "rock")).toEqual({ best: 0.5, slots: [0], noSuperEffective: true, walled: true });
		expect(coverage(["alakazam"], 9, "dark")).toEqual({ best: 0, slots: [0], noSuperEffective: true, walled: true });
	});

	it("rates a single defending type, on the era's chart", () => {
		// Gen 1 Psychic had no Dark or Steel to be walled by.
		expect(analyse(["alakazam"], 1).analysis?.coverage.length).toBe(15);
		expect(coverage(["alakazam"], 1, "poison")?.best).toBe(2);
	});

	it("leaves out an uncounted member's hits", () => {
		// Alolan Rattata's Dark would hit Ghost super-effectively.
		expect(coverage(["rattata-alola", "alakazam"], 4, "ghost")).toEqual({ best: 1, slots: [1], noSuperEffective: true, walled: false });
	});
});

describe("analyseTeam: headlines and footnote", () => {
	const headlines = (members: string[], generation = 9) => analyse(members, generation).analysis?.headlines;

	it("leads with the worst shared weakness, then unresisted types, then types with no super-effective hit", () => {
		// Water, Electric and Rock each have two weak members: Water is first in type order.
		expect(headlines(["charizard", "charizard", "alakazam"])).toEqual([
			"2 members weak to Water",
			"Nothing resists Normal, Water, Electric, Ice, Poison, Flying, Rock, Ghost, Dragon, Dark",
			"No super-effective hit on Normal, Fire, Water, Electric, Ground, Flying, Psychic, Rock, Ghost, Dragon, Dark, Fairy",
		]);
	});

	it("names the shared weakness with the most weak members", () => {
		// Jynx (Ice/Psychic) adds a third Rock weakness and resists Water.
		expect(headlines(["charizard", "charizard", "alakazam", "jynx"])?.[0]).toBe("3 members weak to Rock");
	});

	it("drops a line with nothing to report", () => {
		// One member shares no weakness, so the unresisted types lead.
		expect(headlines(["charizard"])?.[0]?.startsWith("Nothing resists")).toBe(true);
	});

	it("says No shared weaknesses when all three are empty", () => {
		expect(headlines(balancedTeam)).toEqual(["No shared weaknesses"]);
	});

	it("always carries the types-only footnote", () => {
		expect(analyse(["charizard"], 1).analysis?.footnote).toBe("Types only: abilities and moves aren't counted.");
		expect(analyse(balancedTeam, 9).analysis?.footnote).toBe("Types only: abilities and moves aren't counted.");
	});
});

describe("analyseTeam: never Active Gen", () => {
	it("gives the same result whatever generation browse has scoped the rows to", () => {
		const team = { members: ["clefairy", "magnemite", "rattata-alola"], generation: 5 };
		const data = () => ({ rows: indexRowsByPokemonName(rows), enabledGenerations: ALL_GENERATIONS });
		const before = analyseTeam(team, data());
		for (const activeGen of [1, 6, 9]) {
			// Browse scopes the same row objects to its Active Gen (a memo per row).
			scopeRowsToActiveGen(rows, activeGen);
			expect(analyseTeam(team, data())).toEqual(before);
		}
		// Clefairy stays Normal on this Gen 5 team.
		expect(before.members[0]?.types).toEqual(["normal"]);
	});
});

describe("formatMultiplier", () => {
	it("writes each multiplier as a cell shows it", () => {
		expect([4, 2, 1, 0.5, 0.25, 0, null].map((x) => formatMultiplier(x, false))).toEqual(["4×", "2×", "1×", "½", "¼", "0", ""]);
		expect(formatMultiplier(1, true)).toBe("");
	});
});
