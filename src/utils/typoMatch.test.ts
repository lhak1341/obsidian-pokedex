import { describe, expect, it } from "vitest";
import { typoDistance, typoAllowance } from "./typoMatch";

describe("typoDistance", () => {
	it("is 0 when the query is inside the name", () => {
		expect(typoDistance("chu", "pikachu")).toBe(0);
	});

	it("counts a missing, extra or wrong letter as one typo", () => {
		expect(typoDistance("gyrados", "gyarados")).toBe(1);
		expect(typoDistance("feraligator", "feraligatr")).toBe(1);
		expect(typoDistance("pikachoo", "pikachu")).toBe(2);
		expect(typoDistance("bulbasuar", "bulbasaur")).toBe(1);
	});

	it("matches a mistyped start of a name, so a half-typed name still finds it", () => {
		expect(typoDistance("gyrad", "gyarados")).toBe(1);
	});
});

describe("typoAllowance", () => {
	it("allows no typo below five letters, one up to seven, two from eight", () => {
		expect(typoAllowance("pika")).toBe(0);
		expect(typoAllowance("gyrad")).toBe(1);
		expect(typoAllowance("gyrados")).toBe(1);
		expect(typoAllowance("pikachoo")).toBe(2);
	});

	it("allows none for a type word, which means the type (Type suggestion), not a near-miss name", () => {
		// Live, "water" matched no name and fell back to Caterpie and Wattrel.
		expect(typoAllowance("water")).toBe(0);
		expect(typoAllowance(" Psychic ")).toBe(0);
	});

	it("allows none for a query with a digit (a dex number search)", () => {
		expect(typoAllowance("12345")).toBe(0);
	});
});
