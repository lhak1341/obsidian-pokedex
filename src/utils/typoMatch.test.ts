import { describe, expect, it } from "vitest";
import { closestName, typoDistance, typoAllowance } from "./typoMatch";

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

describe("closestName", () => {
	const names = (...list: string[]) => list.map((n): [string, string] => [n, n]);

	it("gives the name fewest typos away, within the allowance", () => {
		expect(closestName("gyrados", names("gyarados", "golduck"))).toBe("gyarados");
		// Two typos in a seven-letter name: past its one.
		expect(closestName("gyradoz", names("gyarados"))).toBeNull();
	});

	it("prefers the name nearest in length, a typo rather than a completion", () => {
		expect(closestName("meoth", names("venomoth", "meowth"))).toBe("meowth");
		expect(closestName("pidgeo", names("pidgeotto", "pidgeot"))).toBe("pidgeot");
	});

	it("breaks a remaining tie by the candidates' order", () => {
		expect(closestName("abcdx", names("abcde", "abcdf"))).toBe("abcde");
		expect(closestName("abcdx", names("abcdf", "abcde"))).toBe("abcdf");
	});

	it("returns the value a matching text stands for", () => {
		expect(closestName("thunderbolx", [["thunderbolt", 85] as const, ["thunder", 87] as const])).toBe(85);
	});
});
