import { describe, expect, it } from "vitest";
import { offeredTypes } from "./typing";

describe("offeredTypes", () => {
	it("offers no Fairy at Active Gen 3 with Gens 1-3 enabled, and Dark and Steel from Gen 2", () => {
		const offered = offeredTypes(3, [1, 2, 3], []);
		expect(offered.includes("fairy")).toBe(false);
		expect(offered.includes("dark") && offered.includes("steel")).toBe(true);
		expect(offered).toHaveLength(17);
	});

	it("keeps Fairy at Active Gen 3 when a later generation is enabled, for the later Pokémon it finds", () => {
		expect(offeredTypes(3, [1, 2, 3, 4, 5, 6, 7, 8, 9], []).includes("fairy")).toBe(true);
	});

	it("keeps a type newer than the Active Gen when the Active Gen alone is newer than every enabled generation", () => {
		expect(offeredTypes(6, [1], []).includes("fairy")).toBe(true);
	});

	it("offers only Gen 1's fifteen types in Gen 1 alone", () => {
		const offered = offeredTypes(1, [1], []);
		expect(offered).toHaveLength(15);
		expect(["dark", "steel", "fairy"].some((type) => offered.includes(type))).toBe(false);
	});

	it("keeps a selected type that is no longer offered, in its usual place", () => {
		const offered = offeredTypes(1, [1], ["fairy", "steel"]);
		expect(offered.slice(-2)).toEqual(["steel", "fairy"]);
		expect(offered.includes("dark")).toBe(false);
	});
});
