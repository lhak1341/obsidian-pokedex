import { describe, expect, it } from "vitest";
import { GENERATIONS } from "../data/constants";
import { abilityName } from "../data/abilityNames";
import { holdableItem } from "../data/holdableItems";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import type { MoveDetail, MoveEntry, PokedexTableRow } from "../data/types";
import { scopeRowsToActiveGen } from "./activeGenScope";
import { analyseTeam, formatMultiplier, TEAM_ANALYSIS_FOOTNOTE, type TeamData } from "./teamAnalysis";
import type { TeamMember } from "./teamNote";
import { indexRowsByPokemonName, teamRoster } from "./teamRoster";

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

// Abilities dated the way PokeAPI dates them (past_abilities' generation is
// the last one it applied): Gengar lost Levitate to Cursed Body in Gen 7.
const gengar = makeRow({
	id: 94,
	name: "gengar",
	pokemonName: "gengar",
	types: ["ghost", "poison"],
	abilitiesAllGens: {
		current: [{ slot: 1, name: "cursed-body", isHidden: false }],
		past: [{ throughGen: 6, slots: [{ slot: 1, name: "levitate", isHidden: false }] }],
	},
});
const shedinja = makeRow({ id: 292, name: "shedinja", pokemonName: "shedinja", types: ["bug", "ghost"], abilities: ["wonder-guard"] });
// Two regular abilities and a hidden one, the hidden one dated from Gen 5.
const snorlax = makeRow({
	id: 143,
	name: "snorlax",
	pokemonName: "snorlax",
	types: ["normal"],
	abilitiesAllGens: {
		current: [
			{ slot: 1, name: "immunity", isHidden: false },
			{ slot: 2, name: "thick-fat", isHidden: false },
			{ slot: 3, name: "gluttony", isHidden: true },
		],
		past: [{ throughGen: 4, slots: [{ slot: 3, name: null, isHidden: true }] }],
	},
});
const mrMime = makeRow({ id: 122, name: "mr-mime", pokemonName: "mr-mime", types: ["psychic"], abilities: ["soundproof", "filter"] });
const raichu = makeRow({ id: 26, name: "raichu", pokemonName: "raichu", types: ["electric"], abilities: ["static", "lightning-rod"] });

const rows: PokedexTableRow[] = [charizard, alakazam, magnemite, clefairy, lucario, rattata, alolanRattata, jynx, gengar, shedinja, snorlax, mrMime, raichu, ...balanced];
const balancedTeam = balanced.map((r) => r.pokemonName);
const ALL_GENERATIONS = GENERATIONS.map((g) => g.id);
// A member as the note reads it: a bare name, or a name with moves.
const member = (name: string, moves: string[] = [], ability: string | null = null, item: string | null = null): TeamMember => ({ name, ability, item, moves });
const withAbility = (name: string, ability: string): TeamMember => member(name, [], ability);
const analyse = (
	members: (string | TeamMember)[],
	generation: number | null,
	from: readonly PokedexTableRow[] = rows,
	enabledGenerations: readonly number[] = ALL_GENERATIONS,
	extra: Partial<Pick<TeamData, "moveDetails" | "learnsets" | "preEvolutionLearnsets">> & { game?: string | null } = {},
) => {
	const team = { members: members.map((m) => (typeof m === "string" ? member(m) : m)), generation, game: extra.game ?? null };
	return analyseTeam(team, teamRoster(team, indexRowsByPokemonName(from)), {
		enabledGenerations,
		moveDetails: extra.moveDetails ?? new Map(),
		learnsets: extra.learnsets ?? new Map(),
		preEvolutionLearnsets: extra.preEvolutionLearnsets ?? new Map(),
	});
};

// One member's multiplier against an attacking type, from the defence table.
function defence(members: (string | TeamMember)[], generation: number, attacking: string, slot = 0): number | null {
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
		expect(analyse([], 9)).toEqual({ members: [], warnings: [], game: "scarlet-violet", failedMoves: [], unknownMoves: [], unknownAbilities: [], analysis: null });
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
		// Water, Electric and Rock each have two weak members, at 4x only on Rock; Water is before Electric in type order.
		expect(headlines(["charizard", "charizard", "alakazam"])).toEqual([
			"2 members weak to Rock (all 4×), 2 to Water, 2 to Electric",
			"Nothing resists Normal, Water, Electric, Ice, Poison, Flying, Rock, Ghost, Dragon, Dark",
			"No super-effective hit on Normal, Fire, Water, Electric, Ground, Flying, Psychic, Rock, Ghost, Dragon, Dark, Fairy",
		]);
	});

	it("names the shared weakness with the most weak members", () => {
		// Jynx (Ice/Psychic) adds a third Rock weakness and resists Water.
		expect(headlines(["charizard", "charizard", "alakazam", "jynx"])?.[0]?.startsWith("3 members weak to Rock (2 at 4×), ")).toBe(true);
	});

	it("ranks a weakness by its weak members, a 4x one counting twice, and names the next two", () => {
		// All three are weak to Electric and Rock; Rock is 4x on each.
		const fliers = [charizard, makeRow({ id: 146, name: "moltres", pokemonName: "moltres", types: ["fire", "flying"] }), makeRow({ id: 12, name: "butterfree", pokemonName: "butterfree", types: ["bug", "flying"] })];
		const view = analyse(fliers.map((r) => r.pokemonName), 4, fliers);
		expect(view.analysis?.headlines[0]).toBe("3 members weak to Rock (all 4×), 3 to Electric, 2 to Water");
		expect(view.analysis?.defence.find((r) => r.type === "rock")?.veryWeak).toBe(3);
	});

	it("says how many of the weak members are 4x when not all are, and counts the weaknesses past three", () => {
		// Charizard is 4x weak to Rock, Jynx 2x.
		expect(headlines(["charizard", "jynx"])?.[0]).toBe("2 members weak to Rock (1 at 4×)");
		// Two Jynx: Fire, Bug, Rock, Ghost, Dark, Steel.
		expect(headlines(["jynx", "jynx"])?.[0]).toBe("2 members weak to Fire, 2 to Bug, 2 to Rock and 3 more types");
	});

	it("drops a line with nothing to report", () => {
		// One member shares no weakness, so the unresisted types lead.
		expect(headlines(["charizard"])?.[0]?.startsWith("Nothing resists")).toBe(true);
	});

	it("says No shared weaknesses when all three are empty", () => {
		expect(headlines(balancedTeam)).toEqual(["No shared weaknesses"]);
	});

	it("always carries the footnote naming what isn't modelled", () => {
		expect(TEAM_ANALYSIS_FOOTNOTE).toBe(
			"Types, abilities and moves where set. Not modelled: held items, offence abilities (-ate abilities, Scrappy, Tinted Lens), variable-type moves (counted as their listed type), Freeze-Dry.",
		);
		expect(analyse(["charizard"], 1).analysis?.footnote).toBe(TEAM_ANALYSIS_FOOTNOTE);
		expect(analyse(balancedTeam, 9).analysis?.footnote).toBe(TEAM_ANALYSIS_FOOTNOTE);
	});
});

// Move details as the repository caches them (normalizeMoveDetail): today's
// values, and each past entry the values from before its game changed them.
const moveDetail = (type: string, category: MoveDetail["category"] = "special", pastValues: MoveDetail["pastValues"] = []): MoveDetail => ({
	type,
	category,
	power: category === "status" ? null : 90,
	accuracy: 100,
	pp: 15,
	pastValues,
	description: null,
});
const MOVES = new Map<string, MoveDetail | null>([
	["thunderbolt", moveDetail("electric")],
	["high-jump-kick", moveDetail("fighting", "physical")],
	["surf", moveDetail("water")],
	["swords-dance", moveDetail("normal", "status")],
	["seismic-toss", { ...moveDetail("fighting", "physical"), power: null }],
	["low-kick", { ...moveDetail("fighting", "physical"), power: null }],
	["fissure", { ...moveDetail("ground", "physical"), power: null }],
	// Normal until Gold/Silver made it Dark.
	["bite", moveDetail("dark", "physical", [{ versionGroup: "gold-silver", type: "normal", power: null, accuracy: null, pp: null }])],
	// Couldn't load.
	["hydro-pump", null],
]);
const learnset = (entries: [move: string, versionGroup: string][]): MoveEntry[] =>
	entries.map(([name, versionGroup]) => ({ name, versionGroup, learnMethod: "machine", levelLearnedAt: 0 }));

describe("analyseTeam: moves", () => {
	const coverageOf = (view: ReturnType<typeof analyse>, defending: string) => {
		const row = view.analysis?.coverage.find((r) => r.type === defending);
		return row ? { best: row.best, slots: row.bestSlots } : null;
	};
	const withMoves = (members: (string | TeamMember)[], generation = 9, extra: Parameters<typeof analyse>[4] = {}) =>
		analyse(members, generation, rows, ALL_GENERATIONS, { moveDetails: MOVES, ...extra });

	it("judges a member with moves by its moves' types, and one without by STAB", () => {
		// Charizard's Fire hits Grass 2x; Thunderbolt hits it 1/2x.
		expect(coverageOf(withMoves(["charizard"]), "grass")).toEqual({ best: 2, slots: [0] });
		expect(coverageOf(withMoves([member("charizard", ["thunderbolt"])]), "grass")).toEqual({ best: 0.5, slots: [0] });
		expect(coverageOf(withMoves([member("charizard", ["thunderbolt"])]), "water")).toEqual({ best: 2, slots: [0] });
		// Moves change offence only: defence is still the member's typing.
		expect(withMoves([member("charizard", ["thunderbolt"])]).analysis?.defence.find((r) => r.type === "rock")?.multipliers).toEqual([4]);
	});

	it("ignores status moves", () => {
		// Swords Dance is Normal, which would be walled by Ghost.
		const view = withMoves([member("charizard", ["thunderbolt", "swords-dance"])]);
		expect(coverageOf(view, "ghost")).toEqual({ best: 1, slots: [0] });
		// A member with only status moves hits nothing, but still counts.
		const statusOnly = withMoves([member("charizard", ["swords-dance"]), "alakazam"]);
		expect(coverageOf(statusOnly, "poison")).toEqual({ best: 2, slots: [1] });
		expect(coverageOf(statusOnly, "grass")).toEqual({ best: 1, slots: [1] });
		expect(statusOnly.warnings).toEqual([]);
	});

	it("never counts a fixed-damage or one-hit KO move as super effective, nor as resisted", () => {
		const toss = withMoves([member("charizard", ["seismic-toss"])]);
		expect(coverageOf(toss, "normal")).toEqual({ best: 1, slots: [0] });
		expect(coverageOf(toss, "psychic")).toEqual({ best: 1, slots: [0] });
		expect(coverageOf(toss, "ghost")).toEqual({ best: 0, slots: [0] });
		const fissure = withMoves([member("charizard", ["fissure"])]);
		expect(coverageOf(fissure, "fire")).toEqual({ best: 1, slots: [0] });
		expect(coverageOf(fissure, "flying")).toEqual({ best: 0, slots: [0] });
		// No listed power either, but its damage does take the type chart.
		expect(coverageOf(withMoves([member("charizard", ["low-kick"])]), "normal")).toEqual({ best: 2, slots: [0] });
		// A normal move of the same type still counts in full beside it.
		expect(coverageOf(withMoves([member("charizard", ["seismic-toss", "high-jump-kick"])]), "normal")).toEqual({ best: 2, slots: [0] });
	});

	it("lets Seismic Toss hit Ghost in Gen 1 only, where it ignored immunity", () => {
		expect(coverageOf(withMoves([member("charizard", ["seismic-toss"])], 1), "ghost")).toEqual({ best: 1, slots: [0] });
		expect(coverageOf(withMoves([member("charizard", ["seismic-toss"])], 2), "ghost")).toEqual({ best: 0, slots: [0] });
	});

	it("says so when no member has a damaging move, once every move is known", () => {
		const line = "No member has a damaging move";
		const lines = (moves: string[]) => withMoves([member("charizard", moves)]).analysis?.headlines ?? [];
		expect(lines(["swords-dance"]).includes(line)).toBe(true);
		expect(lines(["swords-dance", "thunderbolt"]).includes(line)).toBe(false);
		// Hydro Pump failed to load: it may be the damaging one.
		expect(lines(["swords-dance", "hydro-pump"]).includes(line)).toBe(false);
		expect(lines([]).includes(line)).toBe(false);
	});

	it("resolves a move's type in the team's game", () => {
		// Bite was Normal in Red/Blue: Psychic takes it 1x there, 2x once it is Dark.
		expect(coverageOf(withMoves([member("charizard", ["bite"])], 1), "psychic")).toEqual({ best: 1, slots: [0] });
		expect(coverageOf(withMoves([member("charizard", ["bite"])], 2), "psychic")).toEqual({ best: 2, slots: [0] });
		expect(withMoves([member("charizard", ["bite"])], 1).members[0]?.moves[0]?.shown?.type).toBe("normal");
	});

	it("flags a move the member can't learn in the team's game, and still counts it", () => {
		const learnsets = new Map([["charizard", learnset([["thunderbolt", "sword-shield"], ["surf", "scarlet-violet"]])]]);
		const sv = withMoves([member("charizard", ["thunderbolt", "surf"])], 9, { learnsets });
		expect(sv.members[0]?.moves.map((m) => [m.name, m.illegal])).toEqual([["thunderbolt", true], ["surf", false]]);
		expect(coverageOf(sv, "water")).toEqual({ best: 2, slots: [0] });
		// Legal in the game the team names.
		const swsh = withMoves([member("charizard", ["thunderbolt"])], 8, { learnsets, game: "sword-shield" });
		expect(swsh.members[0]?.moves.map((m) => m.illegal)).toEqual([false]);
		// No learnset loaded, nothing flagged.
		expect(withMoves([member("charizard", ["thunderbolt"])]).members[0]?.moves[0]?.illegal).toBe(false);
		// The cache keeps no Gen 1-2 learnsets, so nothing is flagged there either.
		const gen1 = withMoves([member("charizard", ["bite"])], 1, { learnsets });
		expect(gen1.members[0]?.moves[0]?.illegal).toBe(false);
	});

	it("never flags a move a pre-evolution learns in the team's game", () => {
		// Charmander's Surf, as Staryu's Bubble Beam is Starmie's: learned before it evolves.
		const learnsets = new Map([["charizard", learnset([["thunderbolt", "scarlet-violet"]])]]);
		const preEvolutionLearnsets = new Map([["charizard", [learnset([["surf", "scarlet-violet"], ["bite", "sword-shield"]])]]]);
		const view = withMoves([member("charizard", ["thunderbolt", "surf", "bite"])], 9, { learnsets, preEvolutionLearnsets });
		expect(view.members[0]?.moves.map((m) => [m.name, m.illegal])).toEqual([["thunderbolt", false], ["surf", false], ["bite", true]]);
	});

	it("uses the moves that loaded, and names the ones that didn't", () => {
		// Hydro Pump failed; Thunderbolt loaded.
		const view = withMoves(["alakazam", member("charizard", ["hydro-pump", "thunderbolt"])]);
		expect(view.members[1]?.moves.map((m) => [m.name, m.status])).toEqual([["hydro-pump", "failed"], ["thunderbolt", "loaded"]]);
		expect(view.failedMoves).toEqual([{ slot: 1, move: "hydro-pump", label: "Hydro Pump" }]);
		// Hydro Pump would hit Fire 2x.
		expect(coverageOf(view, "fire")).toEqual({ best: 1, slots: [0, 1] });
		expect(coverageOf(view, "water")).toEqual({ best: 2, slots: [1] });
		expect(view.warnings).toEqual([]);
	});

	it("leaves a member out of offence when none of its moves loaded, never falling back to STAB", () => {
		const view = withMoves(["alakazam", member("charizard", ["hydro-pump"])]);
		expect(view.members[1]?.offenceUncounted).toBe(true);
		// Charizard's Fire would hit Grass 2x.
		expect(coverageOf(view, "grass")).toEqual({ best: 1, slots: [0] });
		expect(view.warnings).toEqual(["1 of 2 members counted on offence"]);
		// Still counted on defence.
		expect(view.analysis?.defence.find((r) => r.type === "rock")?.weak).toBe(1);
		// Moves still loading count the same way, without being named as failed.
		const loading = analyse(["alakazam", member("charizard", ["flamethrower"])], 9);
		expect(loading.members[1]?.moves[0]?.status).toBe("loading");
		expect(loading.failedMoves).toEqual([]);
		expect(coverageOf(loading, "grass")).toEqual({ best: 1, slots: [0] });
	});

	// Values as readTeamNote reads them: the note's "Thunder Bolt" and "Hi Jump
	// Kick" come through as thunder-bolt and hi-jump-kick.
	it("reads a hand-written move as the move its spelling matches, by its PokeAPI name", () => {
		const learnsets = new Map([["charizard", learnset([["thunderbolt", "scarlet-violet"], ["high-jump-kick", "scarlet-violet"]])]]);
		const view = withMoves([member("charizard", ["thunder-bolt", "hi-jump-kick"])], 9, { learnsets });
		const moves = view.members[0]?.moves ?? [];
		// Details and legality by the PokeAPI name, shown by the English one.
		expect(moves.map((m) => [m.name, m.known?.name, m.label, m.status, m.illegal])).toEqual([
			["thunder-bolt", "thunderbolt", "Thunderbolt", "loaded", false],
			["hi-jump-kick", "high-jump-kick", "High Jump Kick", "loaded", false],
		]);
		// Counted on offence: Thunderbolt hits Water 2x, High Jump Kick Normal 2x.
		expect(coverageOf(view, "water")).toEqual({ best: 2, slots: [0] });
		expect(coverageOf(view, "normal")).toEqual({ best: 2, slots: [0] });
	});

	it("shows a picked move by its English name", () => {
		const view = withMoves([member("charizard", ["kings-shield", "u-turn"])]);
		expect(view.members[0]?.moves.map((m) => m.label)).toEqual(["King’s Shield", "U-turn"]);
	});

	it("names a move that couldn't load by its English name", () => {
		// Run together as hand-written, so neither the key nor the label is the name as read.
		const view = withMoves([member("charizard", ["hydropump"])]);
		expect(view.failedMoves).toEqual([{ slot: 0, move: "hydro-pump", label: "Hydro Pump" }]);
	});

	it("reads a move the table doesn't know as unknown: never loaded, never failed, not counted", () => {
		// Even with details somehow held under its name, it is never looked up.
		const moveDetails = new Map([...MOVES, ["thunderbolx", moveDetail("electric")]]);
		const learnsets = new Map([["charizard", learnset([["surf", "scarlet-violet"]])]]);
		const view = withMoves(["alakazam", member("charizard", ["thunderbolx", "surf"])], 9, { moveDetails, learnsets });
		const moves = view.members[1]?.moves ?? [];
		expect(moves.map((m) => [m.name, m.known, m.label, m.status, m.shown, m.illegal])).toEqual([
			["thunderbolx", null, "Thunderbolx", "unknown", null, false],
			["surf", { name: "surf", label: "Surf" }, "Surf", "loaded", moves[1]?.shown, false],
		]);
		expect(view.failedMoves).toEqual([]);
		expect(view.unknownMoves).toEqual([{ slot: 1, move: "thunderbolx", label: "Thunderbolx", suggestion: { name: "thunderbolt", label: "Thunderbolt" } }]);
		// Surf still counts on offence.
		expect(coverageOf(view, "fire")).toEqual({ best: 2, slots: [1] });
		expect(view.warnings).toEqual([]);
	});

	it("leaves out of offence a member whose moves are all unknown or failed, never falling back to STAB", () => {
		const view = withMoves(["alakazam", member("charizard", ["thunderbolx", "hydro-pump"])]);
		expect(view.members[1]?.offenceUncounted).toBe(true);
		// Charizard's Fire would hit Grass 2x.
		expect(coverageOf(view, "grass")).toEqual({ best: 1, slots: [0] });
		expect(view.warnings).toEqual(["1 of 2 members counted on offence"]);
		// Only the failed one is Retry's.
		expect(view.failedMoves.map((f) => f.move)).toEqual(["hydro-pump"]);
		const allUnknown = withMoves(["alakazam", member("charizard", ["thunderbolx", "flamethrowr"])]);
		expect(allUnknown.members[1]?.offenceUncounted).toBe(true);
		expect(allUnknown.warnings).toEqual(["1 of 2 members counted on offence"]);
	});

	it("offers no suggestion the member already has, which the fix could never write", () => {
		const view = withMoves([member("charizard", ["thunderbolx", "thunder-bolt"]), member("alakazam", ["thunderbolx"])]);
		expect(view.unknownMoves.map((u) => [u.slot, u.suggestion?.name ?? null])).toEqual([
			[0, null],
			[1, "thunderbolt"],
		]);
	});

	it("lists each unknown move by slot with its suggestion, and none for a name under five letters", () => {
		const view = withMoves([member("charizard", ["cutt"]), member("alakazam", ["flamethrowr", "thun"])]);
		expect(view.unknownMoves).toEqual([
			{ slot: 0, move: "cutt", label: "Cutt", suggestion: null },
			{ slot: 1, move: "flamethrowr", label: "Flamethrowr", suggestion: { name: "flamethrower", label: "Flamethrower" } },
			{ slot: 1, move: "thun", label: "Thun", suggestion: null },
		]);
		expect(view.members[1]?.moves.map((m) => m.suggestion?.name ?? null)).toEqual(["flamethrower", null]);
	});

	it("draws no coverage when no member counts on offence", () => {
		const view = withMoves([member("charizard", ["hydro-pump"])]);
		expect(view.analysis?.coverage).toEqual([]);
		expect(view.analysis?.headlines.some((h) => h.startsWith("No super-effective"))).toBe(false);
		expect(view.warnings).toEqual(["0 of 1 members counted on offence"]);
	});
});

describe("analyseTeam: never Active Gen", () => {
	it("gives the same result whatever generation browse has scoped the rows to", () => {
		const team = { members: ["clefairy", "magnemite", "rattata-alola"].map((name) => member(name)), generation: 5, game: null };
		const data = { enabledGenerations: ALL_GENERATIONS, moveDetails: new Map(), learnsets: new Map(), preEvolutionLearnsets: new Map() };
		const read = () => analyseTeam(team, teamRoster(team, indexRowsByPokemonName(rows)), data);
		const before = read();
		for (const activeGen of [1, 6, 9]) {
			// Browse scopes the same row objects to its Active Gen (a memo per row).
			scopeRowsToActiveGen(rows, activeGen);
			expect(read()).toEqual(before);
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

describe("analyseTeam: abilities on defence", () => {
	it("counts Gengar's only ability, Levitate, at Gen 3 but not Cursed Body's Gen 7", () => {
		expect(defence(["gengar"], 3, "ground")).toBe(0);
		expect(defence(["gengar"], 6, "ground")).toBe(0);
		expect(defence(["gengar"], 7, "ground")).toBe(2);
		const at = (generation: number) => analyse(["gengar"], generation).members[0]?.ability;
		expect(at(3)).toEqual({ name: "levitate", known: abilityName("levitate"), key: "levitate", label: "Levitate", written: false, illegal: false, unknown: false, suggestion: null });
		expect(at(7)).toEqual({ name: "cursed-body", known: abilityName("cursed-body"), key: "cursed-body", label: "Cursed Body", written: false, illegal: false, unknown: false, suggestion: null });
	});

	it("assumes nothing for a species with a choice of abilities", () => {
		expect(analyse(["snorlax"], 4).members[0]?.ability).toBe(null);
		expect(defence(["snorlax"], 4, "fire")).toBe(1);
		expect(defence([withAbility("snorlax", "thick-fat")], 4, "fire")).toBe(0.5);
		expect(defence([withAbility("snorlax", "thick-fat")], 4, "ice")).toBe(0.5);
		expect(defence([withAbility("snorlax", "thick-fat")], 4, "fighting")).toBe(2);
	});

	it("lets only super-effective hits through Wonder Guard", () => {
		expect(defence(["shedinja"], 3, "fire")).toBe(2);
		expect(defence(["shedinja"], 3, "rock")).toBe(2);
		expect(defence(["shedinja"], 3, "water")).toBe(0);
		expect(defence(["shedinja"], 3, "grass")).toBe(0);
		expect(defence(["shedinja"], 3, "fighting")).toBe(0);
	});

	it("cuts a super-effective hit to 3/4 with Filter, still counted as weak", () => {
		const team = [withAbility("mr-mime", "filter")];
		expect(defence(team, 4, "bug")).toBe(1.5);
		expect(defence(team, 4, "psychic")).toBe(0.5);
		expect(analyse(team, 4).analysis?.defence.find((r) => r.type === "bug")?.weak).toBe(1);
		expect(formatMultiplier(1.5, true)).toBe("1½×");
		expect(formatMultiplier(3, true)).toBe("3×");
		expect(formatMultiplier(2.5, true)).toBe("2½×");
	});

	it("counts an effect only from the generation it worked that way", () => {
		// Lightning Rod only redirected through Gen 4.
		expect(defence([withAbility("raichu", "lightning-rod")], 4, "electric")).toBe(0.5);
		expect(defence([withAbility("raichu", "lightning-rod")], 5, "electric")).toBe(0);
	});

	it("keeps, flags and still counts an ability the species can't have", () => {
		const team = [withAbility("gengar", "levitate")];
		expect(analyse(team, 7).members[0]?.ability).toEqual({ name: "levitate", known: abilityName("levitate"), key: "levitate", label: "Levitate", written: true, illegal: true, unknown: false, suggestion: null });
		expect(defence(team, 7, "ground")).toBe(0);
		expect(analyse(team, 3).members[0]?.ability?.illegal).toBe(false);
	});

	it("knows a hand-written ability in any spelling of a real one, by its PokeAPI name", () => {
		// As readTeamNote reads "Thick-Fat" and "ThickFat".
		for (const written of ["Thick-Fat", "ThickFat"]) {
			const team = [withAbility("snorlax", written)];
			expect(analyse(team, 4).members[0]?.ability).toEqual({
				name: written,
				known: abilityName("thick-fat"),
				key: "thick-fat",
				label: "Thick Fat",
				written: true,
				illegal: false,
				unknown: false,
				suggestion: null,
			});
			// Counted on defence: Thick Fat halves Fire and Ice.
			expect(defence(team, 4, "fire")).toBe(0.5);
			expect(defence(team, 4, "ice")).toBe(0.5);
		}
		// Levitate's Ground immunity, written the way the game prints it.
		expect(defence([withAbility("gengar", "Levitate")], 3, "ground")).toBe(0);
		// Legality by its PokeAPI name too: Gengar has Levitate in Gen 3, not Gen 7.
		expect(analyse([withAbility("gengar", "LEVITATE")], 3).members[0]?.ability?.illegal).toBe(false);
		expect(analyse([withAbility("gengar", "LEVITATE")], 7).members[0]?.ability?.illegal).toBe(true);
	});

	it("reads an ability the table doesn't know as unknown, not illegal, with the closest ability", () => {
		// As readTeamNote reads "Statik".
		const view = analyse(["alakazam", withAbility("raichu", "statik")], 4);
		const static_ = { name: "static", label: "Static" };
		expect(view.members[1]?.ability).toEqual({
			name: "statik",
			known: null,
			key: "statik",
			label: "Statik",
			written: true,
			illegal: false,
			unknown: true,
			suggestion: static_,
		});
		expect(view.unknownAbilities).toEqual([{ slot: 1, ability: "statik", label: "Statik", suggestion: static_ }]);
		// The member still counts: only its ability doesn't.
		expect(view.warnings).toEqual([]);
	});

	it("judges a member with an unknown ability as having none, never its species' only one", () => {
		// Gengar's only Gen 3 ability is Levitate, which would make Ground 0.
		const team = [withAbility("gengar", "levitat")];
		expect(defence(team, 3, "ground")).toBe(2);
		expect(analyse(team, 3).unknownAbilities.map((u) => u.suggestion?.name ?? null)).toEqual(["levitate"]);
		expect(defence([withAbility("snorlax", "thick-fatt")], 4, "fire")).toBe(1);
	});

	it("tells an unknown ability apart offline, before the member's row loads", () => {
		const ability = analyse([withAbility("gengar", "levitat")], 7, []).members[0]?.ability;
		expect([ability?.unknown, ability?.illegal]).toEqual([true, false]);
	});

	it("offers no suggestion for a short name or a bare As One", () => {
		const view = analyse([withAbility("snorlax", "damq"), withAbility("gengar", "as-one")], 9);
		expect(view.unknownAbilities).toEqual([
			{ slot: 0, ability: "damq", label: "Damq", suggestion: null },
			{ slot: 1, ability: "as-one", label: "As One", suggestion: null },
		]);
	});

	it("reads a real ability no species lists as one it can't have, not unknown", () => {
		const ability = analyse([withAbility("snorlax", "embody-aspect")], 9).members[0]?.ability;
		expect([ability?.unknown, ability?.illegal, ability?.suggestion]).toEqual([false, true, null]);
		expect(analyse([withAbility("snorlax", "embody-aspect")], 9).unknownAbilities).toEqual([]);
	});

	it("ignores an ability on a Gen 1-2 team, which had none", () => {
		const team = [withAbility("gengar", "levitate")];
		expect(analyse(team, 2).members[0]?.ability).toBe(null);
		expect(analyse(team, 2).members[0]?.abilityOptions).toEqual([]);
		expect(defence(team, 2, "ground")).toBe(2);
	});

	it("offers the species' abilities at the team's generation, hidden one marked", () => {
		const options = (generation: number) => analyse(["snorlax"], generation).members[0]?.abilityOptions;
		expect(options(4)).toEqual([
			{ name: "immunity", isHidden: false },
			{ name: "thick-fat", isHidden: false },
		]);
		expect(options(5)).toEqual([
			{ name: "immunity", isHidden: false },
			{ name: "thick-fat", isHidden: false },
			{ name: "gluttony", isHidden: true },
		]);
		expect(analyse(["missingno"], 5).members[0]?.abilityOptions).toEqual([]);
	});

	it("doesn't flag an ability before the member's row has loaded", () => {
		const view = analyse([withAbility("gengar", "levitate")], 7, []);
		expect(view.members[0]?.ability?.illegal).toBe(false);
	});
});

describe("analyseTeam: held items", () => {
	const holding = (name: string, item: string): TeamMember => member(name, [], null, item);
	const itemAt = (team: TeamMember[], generation: number | null) => analyse(team, generation).members[0]?.item;

	it("shows a written item with its name and effect from the items table", () => {
		expect(itemAt([holding("snorlax", "leftovers")], 2)).toEqual({ name: "leftovers", known: holdableItem("leftovers"), illegal: null });
		expect(holdableItem("leftovers")?.label).toBe("Leftovers");
	});

	it("keeps and flags an item from after the team's generation", () => {
		expect(itemAt([holding("lucario", "covert-cloak")], 4)).toEqual({
			name: "covert-cloak",
			known: holdableItem("covert-cloak"),
			illegal: "later-generation",
		});
		expect(itemAt([holding("lucario", "covert-cloak")], 9)?.illegal).toBe(null);
	});

	it("knows an item written the way the game prints it", () => {
		const item = itemAt([holding("snorlax", "normalium-z")], 7);
		expect([item?.name, item?.known?.name, item?.illegal]).toEqual(["normalium-z", "normalium-z--held", null]);
		expect(itemAt([holding("farfetchd", "leek")], 8)?.known?.name).toBe("stick");
	});

	it("keeps and flags an item that isn't a held item", () => {
		expect(itemAt([holding("lucario", "leftover")], 4)).toEqual({ name: "leftover", known: null, illegal: "unknown" });
		expect(itemAt([holding("lucario", "potion")], 4)?.illegal).toBe("unknown");
	});

	it("ignores an item on a Gen 1 team, which had none, and on a team without a generation", () => {
		expect(itemAt([holding("snorlax", "leftovers")], 1)).toBe(null);
		expect(itemAt([holding("snorlax", "leftovers")], null)).toBe(null);
		expect(itemAt([member("snorlax")], 4)).toBe(null);
	});

	it("doesn't need the member's row", () => {
		expect(analyse([holding("lucario", "choice-scarf")], 4, []).members[0]?.item?.illegal).toBe(null);
	});

	it("leaves the analysis alone: held items aren't modelled", () => {
		const plain = analyse(["lucario", "snorlax"], 5).analysis;
		const holdingItems = analyse([holding("lucario", "air-balloon"), holding("snorlax", "covert-cloak")], 5).analysis;
		expect(holdingItems).toEqual(plain);
		expect(holdingItems?.defence.find((r) => r.type === "ground")?.multipliers[0]).toBe(2);
	});
});
