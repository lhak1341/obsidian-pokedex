import { describe, expect, it } from "vitest";
import { bundledPack } from "./bundledPack";
import { closestMove, moveMatches, moveText } from "./moveNames";

// Values as readTeamNote reads them: "Thunderbolx" comes through as
// thunderbolx, "Thunder Bolx" as thunder-bolx.
const suggested = (written: string) => closestMove(written)?.name ?? null;

describe("closestMove", () => {
	it("suggests the closest move in the whole table, by its PokeAPI and English names", () => {
		expect(closestMove("thunderbolx")).toEqual({ name: "thunderbolt", label: "Thunderbolt" });
		expect(suggested("thunder-bolx")).toBe("thunderbolt");
		// One typo from the English name: King's Shield's apostrophe is read away.
		expect(suggested("kings-sheild")).toBe("kings-shield");
		// Reached only by its English name: "Visegr" is one typo from vise-grip,
		// two (past a six-letter name's one) from vice-grip.
		expect(suggested("visegr")).toBe("vice-grip");
	});

	it("prefers the move nearest in length to what was written, as members do", () => {
		// Inside Thunder, Thunderbolt, Thunder Punch and Thunder Shock: the typo,
		// not a longer completion.
		expect(suggested("thunde")).toBe("thunder");
	});

	it("allows the typos a search would, and suggests nothing further off", () => {
		// Eleven letters allow two typos, five one.
		expect(suggested("flamethrowr")).toBe("flamethrower");
		expect(suggested("flamthrowr")).toBe("flamethrower");
		expect(suggested("surff")).toBe("surf");
		expect(suggested("qqqqqqqqqq")).toBeNull();
	});

	it("suggests nothing for a name under five letters", () => {
		expect(suggested("cutt")).toBeNull();
		// Inside Thunder, so only the length rule keeps it out.
		expect(suggested("thun")).toBeNull();
	});
});

describe("moveText", () => {
	it("is the English name, from any spelling of the move", () => {
		expect(moveText("vice-grip")).toBe("Vise Grip");
		expect(moveText("SolarBeam")).toBe("Solar Beam");
	});

	it("is the name's own words for a move the pack lacks", () => {
		expect(moveText("splosh-attack")).toBe("Splosh Attack");
	});
});

describe("moveMatches", () => {
	it("finds every move by the name on screen", () => {
		const moves = bundledPack.records("moves");
		expect(moves.length).toBeGreaterThan(0);
		expect(moves.filter(({ name }) => !moveMatches(name, moveText(name))).map((m) => m.name)).toEqual([]);
		expect(moveMatches("surf", "Vise Grip")).toBe(false);
	});
});
