import { describe, expect, it } from "vitest";
import { GENERATIONS } from "../data/constants";
import { makeRow } from "../data/__fixtures__/rows";
import type { MoveDetail, MoveEntry } from "../data/types";
import { analyseTeam } from "./teamAnalysis";
import { type MemberCard, memberCard } from "./teamMemberCard";
import type { TeamMember } from "./teamNote";
import { indexRowsByPokemonName, teamRoster } from "./teamRoster";

// Every member here comes out of analyseTeam, never written by hand, so no
// card is tested in a state the analysis can't produce.
const ROWS = indexRowsByPokemonName([
	makeRow({ id: 25, name: "pikachu", pokemonName: "pikachu", types: ["electric"], abilities: ["static"] }),
	makeRow({ id: 143, name: "snorlax", pokemonName: "snorlax", types: ["normal"], abilities: ["immunity", "thick-fat"] }),
	makeRow({ id: 448, name: "lucario", pokemonName: "lucario", types: ["fighting", "steel"], generationId: 4 }),
]);
const detail = (type: string, category: MoveDetail["category"]): MoveDetail => ({ type, category, power: 90, accuracy: 100, pp: 15, pastValues: [], description: null });
// Surf couldn't load; Toxic, not here, is still loading.
const MOVES = new Map<string, MoveDetail | null>([
	["thunderbolt", detail("electric", "special")],
	["flamethrower", detail("fire", "special")],
	["thunder-wave", detail("electric", "status")],
	["protect", detail("normal", "status")],
	["rest", detail("psychic", "status")],
	["surf", null],
]);
const teaches = (...names: string[]): MoveEntry[] =>
	["ruby-sapphire", "diamond-pearl"].flatMap((versionGroup) => names.map((name) => ({ name, versionGroup, learnMethod: "machine", levelLearnedAt: 0 })));

interface Setup extends Partial<TeamMember> {
	generation?: number | null;
	enabled?: readonly number[];
	loading?: boolean;
	learnset?: MoveEntry[];
}

function card(name: string, { generation = 4, enabled = GENERATIONS.map((g) => g.id), loading = false, learnset, ...set }: Setup = {}): MemberCard {
	const note = { members: [{ name, ability: null, item: null, moves: [], ...set }], generation, game: null };
	const view = analyseTeam(note, teamRoster(note, ROWS), {
		enabledGenerations: enabled,
		moveDetails: MOVES,
		learnsets: new Map(learnset ? [[name, learnset]] : []),
		preEvolutionLearnsets: new Map(),
	});
	const member = view.members[0];
	if (!member) throw new Error("no member");
	return memberCard(member, { generation, gameLabel: "D/P", loading });
}

describe("memberCard: status", () => {
	it("is null for a member that counts", () => {
		expect(card("pikachu").status).toBe(null);
	});

	it("names the generation a later member isn't in", () => {
		expect(card("lucario", { generation: 3 }).status).toEqual({ kind: "later-generation", text: "not in Gen 3" });
	});

	it("offers an unknown name's closest one, when there is one", () => {
		expect(card("pikachoo").status).toEqual({ kind: "unknown", text: "Unknown Pokémon", suggestion: "pikachu" });
		expect(card("zzzzzzzz").status).toEqual({ kind: "unknown", text: "Unknown Pokémon", suggestion: null });
	});

	it("names the member's own generation when that is off, not the team's", () => {
		expect(card("gengar", { enabled: [4] }).status).toEqual({ kind: "generation-off", text: "Gen 1 is off" });
	});

	it("reads a member with no row as loading while rows stream in, then as failed", () => {
		expect(card("gengar", { loading: true }).status).toEqual({ kind: "not-loaded", text: "Loading...", loading: true });
		expect(card("gengar").status).toEqual({ kind: "not-loaded", text: "Couldn't load", loading: false });
	});
});

describe("memberCard: ability cell", () => {
	it("shows from Gen 3, and never without a generation", () => {
		expect(card("snorlax", { generation: 2, ability: "immunity" }).ability).toBe(null);
		expect(card("snorlax", { generation: null, ability: "immunity" }).ability).toBe(null);
		expect(card("snorlax", { generation: 3, ability: "immunity" }).ability).toEqual({ text: "Immunity", title: "Immunity", state: "set" });
	});

	it("asks for a choice when there is one, and names an only ability as implied", () => {
		expect(card("snorlax").ability).toEqual({ text: "Choose", title: "Choose an ability", state: "empty" });
		expect(card("pikachu").ability).toEqual({ text: "Static", title: "Static · its only ability in Gen 4", state: "implied" });
	});

	it("flags one the species can't have, and one no table knows", () => {
		expect(card("pikachu", { ability: "levitate" }).ability).toEqual({ text: "Levitate", title: "Levitate · Pikachu can't have it in Gen 4", state: "flagged" });
		expect(card("pikachu", { ability: "sttaic" }).ability).toEqual({
			text: "Sttaic",
			title: "Pikachu's ability Sttaic isn't an ability · not counted",
			state: "flagged",
		});
	});

	it("shows only a written one before the member's row loads", () => {
		expect(card("gengar").ability).toBe(null);
		expect(card("gengar", { ability: "levitate" }).ability).toEqual({ text: "Levitate", title: "Levitate", state: "set" });
	});
});

describe("memberCard: item cell", () => {
	it("shows from Gen 2, and never without a generation", () => {
		expect(card("pikachu", { generation: 1, item: "leftovers" }).item).toBe(null);
		expect(card("pikachu", { generation: null, item: "leftovers" }).item).toBe(null);
		expect(card("pikachu", { generation: 2, item: "leftovers" }).item).toEqual({ text: "Leftovers", title: "Leftovers", state: "set" });
	});

	it("asks for a choice with no row, but not for an unknown name", () => {
		expect(card("gengar").item).toEqual({ text: "Choose", title: "Choose a held item", state: "empty" });
		expect(card("pikachoo").item).toBe(null);
		expect(card("pikachoo", { item: "leftovers" }).item?.text).toBe("Leftovers");
	});

	it("flags a later generation's item, and one no table knows", () => {
		expect(card("pikachu", { item: "covert-cloak" }).item).toEqual({
			text: "Covert Cloak",
			title: "Covert Cloak · Pikachu can't hold Covert Cloak in Gen 4: it's from Gen 9",
			state: "flagged",
		});
		expect(card("pikachu", { item: "leftoverz" }).item).toEqual({
			text: "Leftoverz",
			title: "Leftoverz · Pikachu's item Leftoverz isn't a held item",
			state: "flagged",
		});
	});
});

describe("memberCard: move cells", () => {
	// Pikachu's one move, as its cell reads.
	const cell = (move: string, setup: Setup = {}) => {
		const found = card("pikachu", { moves: [move], ...setup }).moves[0];
		if (!found) throw new Error("no move");
		const { title, pending, flagged, category } = found;
		return { title, pending, flagged, category };
	};

	it("names the type, and from Gen 4 the category, with its badge", () => {
		expect(cell("thunderbolt")).toEqual({ title: "Thunderbolt · electric, special", pending: false, flagged: false, category: "special" });
		expect(cell("thunderbolt", { generation: 3 })).toEqual({ title: "Thunderbolt · electric", pending: false, flagged: false, category: null });
	});

	it("names a status move as one in any generation, without a badge before Gen 4", () => {
		expect(cell("thunder-wave", { generation: 3 })).toEqual({ title: "Thunder Wave · electric, status", pending: false, flagged: false, category: null });
	});

	it("draws one loading or failed as pending", () => {
		expect(cell("toxic")).toEqual({ title: "Toxic · loading", pending: true, flagged: false, category: null });
		expect(cell("surf")).toEqual({ title: "Surf · couldn't load, not counted", pending: true, flagged: false, category: null });
	});

	it("flags one the member can't learn, and says so whether or not its details loaded", () => {
		const learnset = teaches("thunderbolt");
		expect(cell("thunderbolt", { learnset }).flagged).toBe(false);
		expect(cell("flamethrower", { learnset })).toEqual({
			title: "Flamethrower · fire, special · Pikachu can't learn it in D/P",
			pending: false,
			flagged: true,
			category: "special",
		});
		expect(cell("toxic", { learnset })).toEqual({ title: "Toxic · loading · Pikachu can't learn it in D/P", pending: true, flagged: true, category: null });
		expect(cell("surf", { learnset })).toEqual({
			title: "Surf · couldn't load, not counted · Pikachu can't learn it in D/P",
			pending: true,
			flagged: true,
			category: null,
		});
	});

	it("flags one no table knows, which is never pending", () => {
		expect(cell("tackel")).toEqual({ title: "Pikachu's move Tackel isn't a move · not counted", pending: false, flagged: true, category: null });
	});
});

describe("memberCard: empty move slots", () => {
	const slots = (name: string, moves: string[], setup: Setup = {}) => {
		const { canPickMoves, emptyMoveSlots } = card(name, { moves, ...setup });
		return [canPickMoves, emptyMoveSlots];
	};
	const five = ["thunderbolt", "thunder-wave", "protect", "rest", "surf"];

	it("fills up to four, and draws none past that", () => {
		expect(slots("pikachu", [])).toEqual([true, 4]);
		expect(slots("pikachu", ["thunderbolt"])).toEqual([true, 3]);
		expect(slots("pikachu", five.slice(0, 4))).toEqual([true, 0]);
		expect(slots("pikachu", five)).toEqual([true, 0]);
	});

	it("draws none where moves can't be picked: Gens 1-2, no generation, no row", () => {
		expect(slots("pikachu", [], { generation: 3 })).toEqual([true, 4]);
		expect(slots("pikachu", [], { generation: 2 })).toEqual([false, 0]);
		expect(slots("pikachu", [], { generation: null })).toEqual([false, 0]);
		expect(slots("gengar", [])).toEqual([false, 0]);
	});
});
