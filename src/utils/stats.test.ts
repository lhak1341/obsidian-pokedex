import { describe, expect, it } from "vitest";
import { STAT_BAR_CEILING, statBarFraction, totalStat } from "./stats";

describe("totalStat", () => {
	it("sums all six base stats", () => {
		expect(totalStat({ hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 })).toBe(318);
	});
});

// The single-Pokemon bars share one scale, so a Pokemon alone in the list
// still shows its stats against each other (Cranidos's 125 Attack towered
// over nothing when the tap panel scaled each stat by the shown rows).
describe("statBarFraction", () => {
	it("scales every stat against the same ceiling", () => {
		expect(statBarFraction(125)).toBe(125 / STAT_BAR_CEILING);
		expect(statBarFraction(30)).toBe(30 / STAT_BAR_CEILING);
	});

	it("caps an outlier above the ceiling at a full bar", () => {
		expect(statBarFraction(255)).toBe(1);
	});
});
