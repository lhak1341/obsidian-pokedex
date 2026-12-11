import { describe, expect, it } from "vitest";
import { CATEGORY_EXCEPTIONS, MOVE_VERSION_GROUPS } from "../data/constants";
import type { MoveCategory, MoveDetail } from "../data/types";
import { resolveMoveForGame } from "./moveForGame";

function detail(category: MoveCategory): MoveDetail {
	return { type: "normal", category, power: null, accuracy: null, pp: 20, pastValues: [], description: null };
}

describe("resolveMoveForGame", () => {
	// PokeAPI's current category, the game, and what that game shows. Sources:
	// the rows of CATEGORY_EXCEPTIONS.
	it.each<[string, MoveCategory, string, MoveCategory]>([
		["water-shuriken", "special", "x-y", "physical"],
		["water-shuriken", "special", "omega-ruby-alpha-sapphire", "physical"],
		["spikes", "status", "legends-arceus", "physical"],
		["stealth-rock", "status", "legends-arceus", "physical"],
		["double-hit", "physical", "legends-arceus", "status"],
		["dark-void", "status", "legends-za", "special"],
	])("shows %s (%s now) in %s as %s", (name, current, versionGroup, shown) => {
		expect(resolveMoveForGame(name, detail(current), versionGroup).category).toBe(shown);
	});

	it("shows PokeAPI's category in every other game", () => {
		expect(resolveMoveForGame("water-shuriken", detail("special"), "sun-moon").category).toBe("special");
		expect(resolveMoveForGame("spikes", detail("status"), "sword-shield").category).toBe("status");
		expect(resolveMoveForGame("dark-void", detail("status"), "legends-arceus").category).toBe("status");
		expect(resolveMoveForGame("tackle", detail("physical"), "x-y").category).toBe("physical");
	});
});

describe("CATEGORY_EXCEPTIONS", () => {
	it("is keyed by games the move table has a tab for", () => {
		expect(Object.keys(CATEGORY_EXCEPTIONS).filter((group) => !MOVE_VERSION_GROUPS.includes(group))).toEqual([]);
	});

	it("carries the Legends games' power, none as null, and leaves Water Shuriken's out", () => {
		expect(CATEGORY_EXCEPTIONS["legends-arceus"]).toEqual({
			spikes: { category: "physical", power: 40 },
			"stealth-rock": { category: "physical", power: 40 },
			"double-hit": { category: "status", power: null },
		});
		expect(CATEGORY_EXCEPTIONS["legends-za"]).toEqual({ "dark-void": { category: "special", power: 60 } });
		for (const group of ["x-y", "omega-ruby-alpha-sapphire"]) {
			expect("power" in CATEGORY_EXCEPTIONS[group]["water-shuriken"], group).toBe(false);
		}
	});
});
