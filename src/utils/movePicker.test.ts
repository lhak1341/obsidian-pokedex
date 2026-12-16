import { describe, expect, it } from "vitest";
import type { MoveDetail, MoveEntry } from "../data/types";
import { balanceMoveColumns, movePickerColumnCount, resolveMovePicker, type MovePickerRow } from "./movePicker";

// A Team member's move picker (#65): the detail screen's move table for the
// team's game, with a search across every learn-method tab and a type filter.
// Raw in (a learnset in every cached game, cached MoveDetails), what the
// picker draws out.

const learned = (name: string, learnMethod: string, versionGroup = "x-y", levelLearnedAt = 0): MoveEntry => ({
	name,
	levelLearnedAt,
	learnMethod,
	versionGroup,
});

const detail = (type: string, over: Partial<MoveDetail> = {}): MoveDetail => ({
	type,
	category: "special",
	power: 90,
	accuracy: 100,
	pp: 15,
	pastValues: [],
	description: null,
	...over,
});

// Pikachu-ish, X/Y plus a move only another game teaches.
const learnset: MoveEntry[] = [
	learned("thunder-shock", "level-up", "x-y", 1),
	learned("quick-attack", "level-up", "x-y", 10),
	learned("thunderbolt", "level-up", "x-y", 29),
	learned("thunderbolt", "machine"),
	learned("charm", "egg"),
	learned("volt-tackle", "egg"),
	learned("thunder-punch", "tutor"),
	learned("surf", "machine", "black-white"),
	learned("charm", "egg", "black-white"),
	learned("light-screen", "form-change"),
];

const details = new Map<string, MoveDetail | null>([
	["thunder-shock", detail("electric", { power: 40 })],
	["quick-attack", detail("normal", { category: "physical", power: 40 })],
	["thunderbolt", detail("electric")],
	// Normal before X/Y changed it: each game shows its own.
	["charm", detail("fairy", { category: "status", power: null, pastValues: [{ versionGroup: "x-y", type: "normal", power: null, accuracy: null, pp: null }] })],
	["thunder-punch", detail("electric", { category: "physical", power: 75 })],
	["surf", detail("water")],
	// volt-tackle still loading; a failed load is null.
]);

const pick = (choice: { method?: string; query?: string; type?: string | null } = {}, taken: string[] = [], game = "x-y", generation = 6) =>
	resolveMovePicker(learnset, game, generation, { method: "level-up", query: "", type: null, ...choice }, details, taken);

const labels = (rows: MovePickerRow[]) =>
	rows.map((r) => (r.kind === "method" ? `[${r.label}]` : `${r.move.name}${r.taken ? "*" : ""}`));

describe("resolveMovePicker", () => {
	it("shows one learn-method tab at a time, from the team's game only", () => {
		const view = pick();
		expect(view.methodTabs.map((t) => t.key)).toEqual(["level-up", "machine", "egg", "tutor"]);
		expect(view.method).toBe("level-up");
		expect(view.searching).toBe(false);
		expect(labels(view.rows)).toEqual(["thunder-shock", "quick-attack", "thunderbolt"]);
		expect(view.showLevel).toBe(true);
		expect(labels(pick({ method: "machine" }).rows)).toEqual(["thunderbolt"]);
		expect(pick({ method: "machine" }).showLevel).toBe(false);
	});

	it("falls back to the first tab when the chosen one teaches nothing here", () => {
		expect(pick({ method: "reminder" }).method).toBe("level-up");
		expect(pick({}, [], "black-white", 5).methodTabs.map((t) => t.key)).toEqual(["machine", "egg"]);
	});

	it("searches every tab, grouped under each tab it matched in", () => {
		const view = pick({ query: "thunder" });
		expect(view.searching).toBe(true);
		expect(view.method).toBeNull();
		expect(labels(view.rows)).toEqual([
			"[Level-Up]", "thunder-shock", "thunderbolt",
			"[Machine]", "thunderbolt",
			"[Tutor]", "thunder-punch",
		]);
		// A level-up match brings the Level column.
		expect(view.showLevel).toBe(true);
		expect(pick({ query: "punch" }).showLevel).toBe(false);
	});

	it("matches a name however it is spaced or cased", () => {
		for (const query of ["Thunder Punch", " thunder-punch ", "thunderpunch", "THUNDER P"]) {
			expect(labels(pick({ query }).rows)).toEqual(["[Tutor]", "thunder-punch"]);
		}
		expect(pick({ query: "   " }).searching).toBe(false);
		expect(pick({ query: "surf" }).rows).toEqual([]);
	});

	it("filters by the move's type in the team's game", () => {
		expect(labels(pick({ method: "egg", type: "fairy" }).rows)).toEqual(["charm"]);
		expect(labels(pick({ method: "egg", type: "normal" }).rows)).toEqual([]);
		expect(labels(pick({ method: "egg", type: "normal" }, [], "black-white", 5).rows)).toEqual(["charm"]);
		expect(labels(pick({ query: "t", type: "electric" }).rows)).toEqual([
			"[Level-Up]", "thunder-shock", "thunderbolt",
			"[Machine]", "thunderbolt",
			"[Tutor]", "thunder-punch",
		]);
	});

	it("offers the types the game's moves have, in type order, and counts moves it can't type yet", () => {
		const view = pick({ method: "egg", type: "electric" });
		expect(view.typeOptions).toEqual(["normal", "electric", "fairy"]);
		// volt-tackle is still loading: left out under a type filter, and counted.
		expect(view.untyped).toBe(1);
		expect(pick({ method: "egg" }).untyped).toBe(0);
		expect(labels(pick({ method: "egg" }).rows)).toEqual(["charm", "volt-tackle"]);
		// A chosen type stays offered when nothing has it.
		expect(pick({ type: "dragon" }).typeOptions).toEqual(["normal", "electric", "fairy", "dragon"]);
	});

	it("shows each row's values in the team's game, null while loading", () => {
		const rows = pick({ method: "egg" }).rows;
		const shown = rows.map((r) => (r.kind === "move" ? r.shown?.type ?? null : "heading"));
		expect(shown).toEqual(["fairy", null]);
		const old = pick({ method: "egg" }, [], "black-white", 5).rows;
		expect(old.map((r) => (r.kind === "move" ? r.shown?.type : "heading"))).toEqual(["normal"]);
	});

	it("marks the member's moves as taken", () => {
		expect(labels(pick({ query: "thunder" }, ["thunderbolt"]).rows)).toEqual([
			"[Level-Up]", "thunder-shock", "thunderbolt*",
			"[Machine]", "thunderbolt*",
			"[Tutor]", "thunder-punch",
		]);
	});

	it("has a Category column from Gen 4", () => {
		expect(pick().showCategory).toBe(true);
		expect(pick({}, [], "emerald", 3).showCategory).toBe(false);
		expect(pick().columnCount).toBe(7);
		expect(pick({ method: "egg" }).columnCount).toBe(6);
	});
});

describe("pre-evolution moves", () => {
	// Starmie learns nothing Staryu learns but Water Gun; Staryu teaches
	// Bubble Beam (and Water Gun again, which stays the member's own).
	const starmie = [learned("water-gun", "level-up", "x-y", 1), learned("thunderbolt", "machine")];
	const staryu = { id: 120, label: "Staryu", learnset: [learned("water-gun", "level-up", "x-y", 1), learned("bubble-beam", "level-up", "x-y", 28), learned("bubble-beam", "machine"), learned("tackle", "level-up", "x-y", 1), learned("surf", "machine", "black-white")] };
	const at = (choice: { method?: string; query?: string; columns?: boolean } = {}, pre = [staryu]) =>
		resolveMovePicker(starmie, "x-y", 6, { method: "level-up", query: "", type: null, ...choice }, details, ["bubble-beam"], pre);

	it("offers what only a pre-evolution learns in the game, as its own tab after the learn methods", () => {
		const view = at({ method: "pre-120" });
		expect(view.methodTabs.map((t) => t.label)).toEqual(["Level-Up", "Machine", "As Staryu"]);
		// Once each, Level-Up by level first; another game's Surf and the member's own Water Gun stay out.
		expect(labels(view.rows)).toEqual(["tackle", "bubble-beam*"]);
		expect(view.rows.every((r) => r.kind !== "move" || r.move.learnMethod === "level-up")).toBe(true);
		expect(view.groups[0]?.note).toBe("Learned before it evolves");
	});

	it("puts a move two stages learn under the nearer one", () => {
		const charmander = { id: 4, label: "Charmander", learnset: [learned("tackle", "level-up", "x-y", 1), learned("ember", "level-up", "x-y", 7)] };
		const charmeleon = { id: 5, label: "Charmeleon", learnset: [learned("ember", "level-up", "x-y", 7)] };
		const view = at({ columns: true }, [charmander, charmeleon]);
		expect(view.groups.map((g) => [g.label, g.rows.map((r) => r.move.name)])).toEqual([
			["Level-Up", ["water-gun"]],
			["Machine", ["thunderbolt"]],
			["As Charmander", ["tackle"]],
			["As Charmeleon", ["ember"]],
		]);
	});

	it("draws every section side by side as columns, with no tab chosen, and a search narrows each", () => {
		const columns = at({ columns: true });
		expect(columns.method).toBeNull();
		expect(columns.groups.map((g) => g.label)).toEqual(["Level-Up", "Machine", "As Staryu"]);
		expect(columns.groups.map((g) => g.showLevel)).toEqual([true, false, true]);
		const searched = at({ columns: true, query: "bubble" });
		expect(searched.groups.map((g) => g.label)).toEqual(["As Staryu"]);
	});
});

describe("movePickerColumnCount", () => {
	it("fits columns of at least the minimum width, never more than the sections", () => {
		expect(movePickerColumnCount(1150, 24, 4)).toBe(3);
		expect(movePickerColumnCount(1150, 24, 2)).toBe(2);
		expect(movePickerColumnCount(500, 24, 4)).toBe(1);
		expect(movePickerColumnCount(0, 24, 3)).toBe(1);
	});
});

describe("balanceMoveColumns", () => {
	it("gives each section, in order, to the column with the fewest rows", () => {
		// Starmie in USUM: Level-Up 7, Machine 36, Tutor 13, As Staryu 10.
		expect(balanceMoveColumns([7, 36, 13, 10], 3)).toEqual([[0, 3], [1], [2]]);
		expect(balanceMoveColumns([7, 36, 13, 10], 2)).toEqual([[0, 2, 3], [1]]);
	});

	it("leaves out a column no section reaches", () => {
		expect(balanceMoveColumns([5], 3)).toEqual([[0]]);
	});
});
