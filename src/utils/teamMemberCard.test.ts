import { describe, expect, it } from "vitest";
import { makeRow } from "../data/__fixtures__/rows";
import type { MoveDetail } from "../data/types";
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
const MOVES = new Map<string, MoveDetail>([
	["thunderbolt", detail("electric", "special")],
	["flamethrower", detail("fire", "special")],
	["thunder-wave", detail("electric", "status")],
	["protect", detail("normal", "status")],
	["rest", detail("psychic", "status")],
	["surf", detail("water", "special")],
]);
function detailsOf(name: string): MoveDetail {
	const found = MOVES.get(name);
	if (!found) throw new Error(`no details for ${name}`);
	return found;
}

interface Setup extends Partial<TeamMember> {
	generation?: number | null;
	// The moves it can learn; without this, any.
	learns?: string[];
}

function card(name: string, { generation = 4, learns, ...set }: Setup = {}): MemberCard {
	const note = { members: [{ name, ability: null, item: null, moves: [], ...set }], generation, game: null };
	const view = analyseTeam(note, teamRoster(note, ROWS), {
		detailsOf,
		canLearn: (_id, move) => !learns || learns.includes(move),
	});
	const member = view.members[0];
	if (!member) throw new Error("no member");
	return memberCard(member, { generation, gameLabel: "D/P" });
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
		expect(card("gengar").status).toEqual({ kind: "generation-off", text: "Gen 1 is off" });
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

	it("flags one the species can't have, and an unknown one", () => {
		expect(card("pikachu", { ability: "levitate" }).ability).toEqual({ text: "Levitate", title: "Levitate · Pikachu can't have it in Gen 4", state: "flagged" });
		expect(card("pikachu", { ability: "sttaic" }).ability).toEqual({
			text: "Sttaic",
			title: "Pikachu's ability Sttaic isn't an ability · not counted",
			state: "flagged",
		});
	});

	it("shows only a written one for a member with no row", () => {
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

	it("flags a later generation's item, and an unknown one", () => {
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
		const { title, flagged, category } = found;
		return { title, flagged, category };
	};

	it("names the type, and from Gen 4 the category, with its badge", () => {
		expect(cell("thunderbolt")).toEqual({ title: "Thunderbolt · electric, special", flagged: false, category: "special" });
		expect(cell("thunderbolt", { generation: 3 })).toEqual({ title: "Thunderbolt · electric", flagged: false, category: null });
	});

	it("names a status move as one in any generation, without a badge before Gen 4", () => {
		expect(cell("thunder-wave", { generation: 3 })).toEqual({ title: "Thunder Wave · electric, status", flagged: false, category: null });
	});

	it("flags one the member can't learn, and says so", () => {
		const learns = ["thunderbolt"];
		expect(cell("thunderbolt", { learns }).flagged).toBe(false);
		expect(cell("flamethrower", { learns })).toEqual({
			title: "Flamethrower · fire, special · Pikachu can't learn it in D/P",
			flagged: true,
			category: "special",
		});
	});

	it("flags an unknown one as not counted", () => {
		expect(cell("tackel")).toEqual({ title: "Pikachu's move Tackel isn't a move · not counted", flagged: true, category: null });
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
