import { describe, expect, it } from "vitest";
import type { PokedexTableRow } from "../data/types";
import { type QuickJumpItem, quickJumpItems, quickJumpMatches, stepQuickJumpNav, suggestedType } from "./quickJump";
import { makeRow } from "../data/__fixtures__/rows";
import { offeredTypes } from "./typing";

// The Type filter with every generation enabled, holding `selected`.
const allOffered = (selected: string[] = []) => ({ selected, offered: offeredTypes(9, [1, 2, 3, 4, 5, 6, 7, 8, 9], selected) });

const row = (id: number, name: string): PokedexTableRow => makeRow({ id, name });

describe("quickJumpMatches", () => {
	const rows = Array.from({ length: 12 }, (_, i) => row(i + 1, `mon${i + 1}`));

	it("returns nothing for an empty query", () => {
		expect(quickJumpMatches(rows, "")).toEqual([]);
		expect(quickJumpMatches(rows, "   ")).toEqual([]);
	});

	it("filters by name substring", () => {
		expect(quickJumpMatches(rows, "mon1").map((r) => r.id)).toEqual([1, 10, 11, 12]);
	});

	it("caps results at the limit", () => {
		expect(quickJumpMatches(rows, "mon", 3)).toHaveLength(3);
	});
});

describe("quickJumpMatches typo fallback", () => {
	it("lists near-miss names, fewest typos first, when nothing matches exactly", () => {
		const rows = [row(26, "raichu"), row(25, "pikachu")];
		// "pikachoo" is 2 typos from "pikachu" and more from "raichu".
		expect(quickJumpMatches(rows, "pikachoo").map((r) => r.id)).toEqual([25]);
		// A nine-letter query allows two typos: "bulbazuxr" is two away,
		// "bulbasaur" one (a swapped pair counts once).
		const ranked = [row(1, "bulbazuxr"), row(2, "bulbasaur")];
		expect(quickJumpMatches(ranked, "bulbasuar").map((r) => r.id)).toEqual([2, 1]);
	});
});

describe("stepQuickJumpNav", () => {
	it("returns none when there are no matches, regardless of key", () => {
		expect(stepQuickJumpNav("ArrowDown", 0, 0)).toEqual({ action: "none" });
		expect(stepQuickJumpNav("Enter", 0, 0)).toEqual({ action: "none" });
	});

	it("wraps ArrowDown past the last index back to 0", () => {
		expect(stepQuickJumpNav("ArrowDown", 2, 3)).toEqual({ action: "move", index: 0 });
	});

	it("wraps ArrowUp past the first index back to the last", () => {
		expect(stepQuickJumpNav("ArrowUp", 0, 3)).toEqual({ action: "move", index: 2 });
	});

	it("selects the active index on Enter", () => {
		expect(stepQuickJumpNav("Enter", 1, 3)).toEqual({ action: "select", index: 1 });
	});

	it("returns none for an unrecognized key", () => {
		expect(stepQuickJumpNav("a", 0, 3)).toEqual({ action: "none" });
	});
});

describe("suggestedType", () => {
	it("suggests the type a query names exactly, in any case and spacing", () => {
		expect(suggestedType("dark", allOffered())).toBe("dark");
		expect(suggestedType("  Dark ", allOffered())).toBe("dark");
	});

	it("suggests nothing for a partial or unknown word", () => {
		expect(suggestedType("dar", allOffered())).toBeNull();
		expect(suggestedType("darkrai", allOffered())).toBeNull();
		expect(suggestedType("", allOffered())).toBeNull();
	});

	it("suggests nothing for a type the Type filter already holds", () => {
		expect(suggestedType("dark", allOffered(["dark"]))).toBeNull();
	});
});

describe("quickJumpItems", () => {
	const rows = [makeRow({ id: 491, name: "darkrai" }), makeRow({ id: 1, name: "bulbasaur" })];
	const describeItem = (item: QuickJumpItem) => (item.kind === "type" ? `type:${item.type}` : item.row.id);

	it("puts the type suggestion ahead of the name matches", () => {
		expect(quickJumpItems(rows, "dark", allOffered()).map(describeItem)).toEqual(["type:dark", 491]);
	});

	it("suggests a type even when no name matches", () => {
		expect(quickJumpItems(rows, "fairy", allOffered()).map(describeItem)).toEqual(["type:fairy"]);
	});

	it("suggests no type the Type filter doesn't offer, and keeps its typo allowance at none", () => {
		const gen1 = { selected: [], offered: offeredTypes(1, [1], []) };
		expect(quickJumpItems([makeRow({ id: 86, name: "seel" })], "steel", gen1)).toEqual([]);
		expect(suggestedType("fairy", gen1)).toBeNull();
		expect(suggestedType("water", gen1)).toBe("water");
	});

	it("offers no type when the caller has no Type filter", () => {
		expect(quickJumpItems(rows, "dark", null).map(describeItem)).toEqual([491]);
	});
});
