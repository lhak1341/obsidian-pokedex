import { describe, expect, it } from "vitest";
import { makeEvolutionNode } from "../data/__fixtures__/rows";
import { describeEvolutionRequirement, nextEvolutionLevels } from "./evolutionRequirement";

describe("nextEvolutionLevels", () => {
	const venusaur = makeEvolutionNode({ id: 3, name: "venusaur", minLevel: 32, trigger: "level-up" });
	const ivysaur = makeEvolutionNode({ id: 2, name: "ivysaur", minLevel: 16, trigger: "level-up", children: [venusaur] });
	const bulbasaur = makeEvolutionNode({ id: 1, name: "bulbasaur", children: [ivysaur] });

	it("returns the level of the id's own next evolution, not the root's", () => {
		expect(nextEvolutionLevels(bulbasaur, 1)).toEqual([16]);
		expect(nextEvolutionLevels(bulbasaur, 2)).toEqual([32]);
	});

	it("returns empty for a final-stage member", () => {
		expect(nextEvolutionLevels(bulbasaur, 3)).toEqual([]);
	});

	it("returns empty for an id not in the chain", () => {
		expect(nextEvolutionLevels(bulbasaur, 999)).toEqual([]);
	});

	it("returns empty when the next evolution has no level threshold (item/trade)", () => {
		const root = makeEvolutionNode({ id: 1, children: [makeEvolutionNode({ id: 2, trigger: "trade" })] });
		expect(nextEvolutionLevels(root, 1)).toEqual([]);
	});

	it("dedupes and sorts levels across multiple branches (e.g. Tyrogue-shaped)", () => {
		const children = [20, 10, 20].map((minLevel, i) => makeEvolutionNode({ id: i + 2, minLevel, trigger: "level-up" }));
		expect(nextEvolutionLevels(makeEvolutionNode({ id: 1, children }), 1)).toEqual([10, 20]);
	});
});

describe("describeEvolutionRequirement", () => {
	const node = makeEvolutionNode;

	it("labels a level-up evolution", () => {
		expect(describeEvolutionRequirement(node({ minLevel: 16, trigger: "level-up" }))).toBe("Lv. 16");
	});

	it("labels an item evolution", () => {
		expect(describeEvolutionRequirement(node({ item: "thunder-stone", trigger: "use-item" }))).toBe(
			"Thunder Stone",
		);
	});

	it("labels a friendship evolution", () => {
		expect(describeEvolutionRequirement(node({ minHappiness: 220, trigger: "level-up" }))).toBe("Friendship");
	});

	it("labels a beauty evolution", () => {
		expect(describeEvolutionRequirement(node({ minBeauty: 170, trigger: "level-up" }))).toBe("Beauty");
	});

	it("labels a known-move evolution", () => {
		expect(describeEvolutionRequirement(node({ knownMove: "mimic", trigger: "level-up" }))).toBe("Knows Mimic");
	});

	it("labels a party-species evolution", () => {
		expect(describeEvolutionRequirement(node({ partySpecies: "remoraid", trigger: "level-up" }))).toBe(
			"remoraid in party",
		);
	});

	it("labels a location evolution", () => {
		expect(describeEvolutionRequirement(node({ location: "mount-coronet", trigger: "level-up" }))).toBe(
			"mount coronet",
		);
	});

	it("labels a non-level-up trigger with no other requirement (e.g. shed)", () => {
		expect(describeEvolutionRequirement(node({ trigger: "shed" }))).toBe("shed");
	});

	it("returns an empty string for a plain level-up with no threshold (root node)", () => {
		expect(describeEvolutionRequirement(node({ trigger: "level-up" }))).toBe("");
	});

	it("appends a relative-physical-stats suffix to a base label", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 20, trigger: "level-up", relativePhysicalStats: 1 })),
		).toBe("Lv. 20 (Atk > Def)");
		expect(
			describeEvolutionRequirement(node({ minLevel: 20, trigger: "level-up", relativePhysicalStats: -1 })),
		).toBe("Lv. 20 (Def > Atk)");
		expect(
			describeEvolutionRequirement(node({ minLevel: 20, trigger: "level-up", relativePhysicalStats: 0 })),
		).toBe("Lv. 20 (Atk = Def)");
	});

	it("overrides an already-matched base label when trigger is trade with a held item", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 1, trigger: "trade", heldItem: "metal-coat" })),
		).toBe("Trade (Metal Coat)");
	});

	it("names a held item as the game does, not by its slug", () => {
		expect(describeEvolutionRequirement(node({ trigger: "trade", heldItem: "kings-rock" }))).toBe("Trade (King’s Rock)");
		expect(describeEvolutionRequirement(node({ trigger: "trade", heldItem: "up-grade" }))).toBe("Trade (Upgrade)");
	});

	it("labels a trade-for-species evolution (e.g. Karrablast <-> Shelmet)", () => {
		expect(
			describeEvolutionRequirement(node({ trigger: "trade", tradeSpecies: "shelmet" })),
		).toBe("Trade (for shelmet)");
	});

	it("appends a rain suffix to a base label (e.g. Sliggoo -> Goodra)", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 50, trigger: "level-up", needsOverworldRain: true })),
		).toBe("Lv. 50 (Rain)");
	});

	it("appends an upside-down suffix to a base label (e.g. Inkay -> Malamar)", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", turnUpsideDown: true })),
		).toBe("Lv. 30 (Upside-down)");
	});

	it("appends a gender suffix to a base label", () => {
		expect(describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", gender: 1 }))).toBe(
			"Lv. 30 (Female)",
		);
		expect(describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", gender: 2 }))).toBe(
			"Lv. 30 (Male)",
		);
	});

	it("appends a time-of-day suffix to a base label, last in the chain", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", timeOfDay: "day" })),
		).toBe("Lv. 30 (Day)");
		expect(
			describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", timeOfDay: "night" })),
		).toBe("Lv. 30 (Night)");
	});

	it("returns a bare time-of-day label when no base label matched", () => {
		expect(describeEvolutionRequirement(node({ trigger: "level-up", timeOfDay: "day" }))).toBe("Day");
	});

	it("labels a take-damage evolution with its threshold (e.g. Runerigus)", () => {
		expect(
			describeEvolutionRequirement(node({ minDamageTaken: 49, usedMove: null, minMoveCount: null, trigger: "take-damage" })),
		).toBe("Take 49+ dmg");
	});

	it("labels a use-move evolution with the move and count (e.g. Hisuian Qwilfish -> Overqwil)", () => {
		expect(
			describeEvolutionRequirement(
				node({ usedMove: "barb-barrage", minMoveCount: 20, trigger: "strong-style-move" }),
			),
		).toBe("Barb Barrage x20");
	});

	it("appends a region suffix to a base label (e.g. Mime Jr. -> Galarian Mr. Mime)", () => {
		expect(
			describeEvolutionRequirement(node({ knownMove: "mimic", trigger: "level-up", region: "galar" })),
		).toBe("Knows Mimic (in Galar)");
	});

	it("returns a bare region label when no base label matched", () => {
		expect(describeEvolutionRequirement(node({ trigger: "level-up", region: "galar" }))).toBe("In Galar");
	});
});
