import { describe, expect, it } from "vitest";
import type { MoveDetail, MoveEntry, MovePastValues } from "../data/types";
import { buildMoveRows, resolveMoveView, type MoveRow } from "./moveRows";

function learned(name: string, learnMethod: string, versionGroup: string, levelLearnedAt = 0): MoveEntry {
	return { name, levelLearnedAt, learnMethod, versionGroup };
}

function labels(rows: MoveRow[]): string[] {
	return rows.map((r) => (r.kind === "divider" ? `divider-${r.level}` : r.move.name));
}

function move(name: string, levelLearnedAt: number): MoveEntry {
	return { name, levelLearnedAt, learnMethod: "level-up", versionGroup: "firered-leafgreen" };
}

describe("buildMoveRows", () => {
	const noDetail = () => null;
	const moves = [move("tackle", 1), move("growl", 3), move("vine-whip", 13), move("razor-leaf", 20)];

	it("returns plain move rows when evolvesAtLevels is empty", () => {
		const rows = buildMoveRows(moves, [], true, noDetail);
		expect(rows.every((r) => r.kind === "move")).toBe(true);
		expect(rows).toHaveLength(4);
	});

	it("returns plain move rows on a non-level-up tab even when evolvesAtLevels is set", () => {
		const rows = buildMoveRows(moves, [16], false, noDetail);
		expect(rows.every((r) => r.kind === "move")).toBe(true);
	});

	it("inserts a divider before the first move past the level", () => {
		const rows = buildMoveRows(moves, [16], true, noDetail);
		expect(rows.map((r) => (r.kind === "divider" ? `divider-${r.level}` : r.move.name))).toEqual([
			"tackle",
			"growl",
			"vine-whip",
			"divider-16",
			"razor-leaf",
		]);
	});

	it("inserts multiple dividers for multiple levels", () => {
		const rows = buildMoveRows(moves, [2, 16], true, noDetail);
		expect(rows.map((r) => (r.kind === "divider" ? `divider-${r.level}` : r.move.name))).toEqual([
			"tackle",
			"divider-2",
			"growl",
			"vine-whip",
			"divider-16",
			"razor-leaf",
		]);
	});

	it("appends a trailing divider for a level past every move's levelLearnedAt", () => {
		const rows = buildMoveRows(moves, [99], true, noDetail);
		expect(rows[rows.length - 1]).toEqual({ kind: "divider", level: 99 });
	});

	it("skips divider rows when numbering moveIndex, preserving the shading invariant", () => {
		const rows = buildMoveRows(moves, [2, 16], true, noDetail);
		const moveIndexes = rows.filter((r) => r.kind === "move").map((r) => (r.kind === "move" ? r.moveIndex : -1));
		expect(moveIndexes).toEqual([0, 1, 2, 3]);
	});
});

// Each case runs the whole chain MoveBrowser renders: version tabs →
// that game's methods → remembered-or-first method → rows.
describe("resolveMoveView", () => {
	const remembered = { version: "scarlet-violet", method: "level-up" };

	it("opens a Champions movepool (every move under Train) on Train, not an empty Level-Up", () => {
		const moves = [learned("protect", "train", "champions"), learned("tackle", "train", "champions")];
		const view = resolveMoveView(moves, 9, remembered, [], {});
		expect(view.version).toBe("champions");
		expect(view.methodTabs.map((t) => t.key)).toEqual(["train"]);
		expect(view.method).toBe("train");
		expect(labels(view.rows)).toEqual(["protect", "tackle"]);
	});

	it("keeps a remembered method across a version switch when the new game has it", () => {
		const moves = [
			learned("tackle", "level-up", "scarlet-violet", 1),
			learned("protect", "machine", "scarlet-violet"),
			learned("growl", "level-up", "legends-za", 1),
			learned("rest", "machine", "legends-za"),
		];
		const sv = resolveMoveView(moves, 9, { version: "scarlet-violet", method: "machine" }, [], {});
		const za = resolveMoveView(moves, 9, { version: "legends-za", method: "machine" }, [], {});
		expect([sv.method, labels(sv.rows)]).toEqual(["machine", ["protect"]]);
		expect([za.version, za.method, labels(za.rows)]).toEqual(["legends-za", "machine", ["rest"]]);
	});

	it("shows the first method when the game lacks the remembered one, and shows it again where it exists", () => {
		const moves = [
			learned("growl", "reminder", "legends-za"),
			learned("tackle", "level-up", "legends-za", 1),
			learned("rest", "machine", "scarlet-violet"),
		];
		const za = resolveMoveView(moves, 9, { version: "legends-za", method: "machine" }, [], {});
		expect(za.methodTabs.map((t) => t.key)).toEqual(["level-up", "reminder"]);
		expect(za.method).toBe("level-up");
		// The same remembered method, unchanged by the fallback above.
		const sv = resolveMoveView(moves, 9, { version: "scarlet-violet", method: "machine" }, [], {});
		expect(sv.method).toBe("machine");
	});

	it("falls back to another generation's tabs and names it as shownGen when the Active Gen has no moves", () => {
		const moves = [learned("pound", "level-up", "diamond-pearl", 1), learned("pound", "level-up", "platinum", 1)];
		const view = resolveMoveView(moves, 3, { version: "firered-leafgreen", method: "level-up" }, [], {});
		expect(view.shownGen).toBe(4);
		expect(view.versionTabs.map((t) => t.key)).toEqual(["diamond-pearl", "platinum"]);
		expect(view.version).toBe("diamond-pearl");
	});

	it("shows Category from Gen 4, judged by the game shown rather than the Active Gen", () => {
		const gen3 = learned("pound", "level-up", "emerald", 1);
		const gen4 = learned("pound", "level-up", "diamond-pearl", 1);
		const at = (moves: MoveEntry[], activeGen: number) => {
			const view = resolveMoveView(moves, activeGen, remembered, [], {});
			return [view.version, view.showCategory];
		};
		expect(at([gen3, gen4], 3)).toEqual(["emerald", false]);
		expect(at([gen3, gen4], 4)).toEqual(["diamond-pearl", true]);
		// The Active Gen has no moves, so another generation's game is shown.
		expect(at([gen4], 3)).toEqual(["diamond-pearl", true]);
		expect(at([gen3], 9)).toEqual(["emerald", false]);
	});

	it("draws evolution dividers on Level-Up only", () => {
		const moves = [
			learned("tackle", "level-up", "scarlet-violet", 1),
			learned("vine-whip", "level-up", "scarlet-violet", 20),
			learned("protect", "machine", "scarlet-violet"),
		];
		const levelUp = resolveMoveView(moves, 9, { version: "scarlet-violet", method: "level-up" }, [16], {});
		const machine = resolveMoveView(moves, 9, { version: "scarlet-violet", method: "machine" }, [16], {});
		expect(labels(levelUp.rows)).toEqual(["tackle", "divider-16", "vine-whip"]);
		expect(labels(machine.rows)).toEqual(["protect"]);
	});

	it("resolves an empty movepool to no tabs, no method and no rows, not even an evolution divider", () => {
		const view = resolveMoveView([], 9, remembered, [16], {});
		expect(view.versionTabs).toEqual([]);
		expect(view.version).toBeNull();
		expect(view.methodTabs).toEqual([]);
		expect(view.method).toBeNull();
		expect(view.rows).toEqual([]);
		expect(view.shownGen).toBe(9);
	});

	it("shows the game's tab but no method or rows when it teaches only by an unlisted method", () => {
		const moves = [learned("volt-tackle", "light-ball-egg", "scarlet-violet")];
		const view = resolveMoveView(moves, 9, remembered, [16], {});
		expect(view.version).toBe("scarlet-violet");
		expect([view.methodTabs, view.method, view.rows]).toEqual([[], null, []]);
	});

	// One PokeAPI past_values entry: the values from before versionGroup's change.
	const before = (versionGroup: string, values: Partial<MovePastValues>): MovePastValues => ({
		type: null, power: null, accuracy: null, pp: null, ...values, versionGroup,
	});
	const detail = (values: Partial<MoveDetail>): MoveDetail => ({
		type: "normal", category: "physical", power: 40, accuracy: 100, pp: 35, pastValues: [], description: null, ...values,
	});

	it("shows each row's values in the Shown game, after a Generation fallback too: Hypnosis in D/P and Platinum", () => {
		const moves = [learned("hypnosis", "level-up", "diamond-pearl", 1), learned("hypnosis", "level-up", "platinum", 1)];
		const moveDetails = {
			hypnosis: detail({
				type: "psychic", category: "status", power: null, accuracy: 60, pp: 20,
				pastValues: [before("diamond-pearl", { accuracy: 60 }), before("platinum", { accuracy: 70 })],
			}),
		};
		// Active Gen 3 has no moves here, so Gen 4's games are shown.
		const shownIn = (version: string) => {
			const view = resolveMoveView(moves, 3, { version, method: "level-up" }, [], moveDetails);
			return [view.version, view.rows.map((r) => (r.kind === "move" ? r.shown?.accuracy : "divider"))];
		};
		expect(shownIn("diamond-pearl")).toEqual(["diamond-pearl", [70]]);
		expect(shownIn("platinum")).toEqual(["platinum", [60]]);
		expect(shownIn("firered-leafgreen")).toEqual(["diamond-pearl", [70]]);
	});

	it("leaves a row without values until its move's details arrive, and resolves the rest", () => {
		const moves = [learned("tackle", "level-up", "scarlet-violet", 1), learned("growl", "level-up", "scarlet-violet", 3)];
		const view = resolveMoveView(moves, 9, remembered, [], { tackle: detail({ power: 40 }) });
		expect(view.rows.map((r) => (r.kind === "move" ? [r.move.name, r.shown?.power ?? null] : []))).toEqual([
			["tackle", 40],
			["growl", null],
		]);
	});

	it("counts the columns it shows: Level on Level-Up, Category from Gen 4", () => {
		const moves = [
			learned("pound", "level-up", "emerald", 1),
			learned("cut", "machine", "emerald"),
			learned("pound", "level-up", "diamond-pearl", 1),
			learned("cut", "machine", "diamond-pearl"),
		];
		const columns = (version: string, method: string) => {
			const view = resolveMoveView(moves, version === "emerald" ? 3 : 4, { version, method }, [], {});
			return [view.showLevel, view.showCategory, view.columnCount];
		};
		expect(columns("diamond-pearl", "level-up")).toEqual([true, true, 7]);
		expect(columns("emerald", "level-up")).toEqual([true, false, 6]);
		expect(columns("diamond-pearl", "machine")).toEqual([false, true, 6]);
		expect(columns("emerald", "machine")).toEqual([false, false, 5]);
	});
});
