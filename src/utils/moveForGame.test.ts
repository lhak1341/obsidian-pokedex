import { describe, expect, it } from "vitest";
import { CATEGORY_EXCEPTIONS, MOVE_VERSION_GROUPS, VERSION_GROUP_RELEASE_ORDER } from "../data/constants";
import type { MoveCategory, MoveDetail, MovePastValues } from "../data/types";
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

// One PokeAPI past_values entry: the values from before versionGroup's change.
function before(versionGroup: string, values: Partial<MovePastValues>): MovePastValues {
	return { type: null, power: null, accuracy: null, pp: null, ...values, versionGroup };
}

// PokeAPI's changes to each move (a field it leaves null is "unchanged"), and
// what the games showed.
describe("resolveMoveForGame, values by era", () => {
	const tackle: MoveDetail = {
		...detail("physical"), power: 40, accuracy: 100, pp: 35,
		pastValues: [before("black-white", { power: 35, accuracy: 95 }), before("sun-moon", { power: 50 })],
	};

	it.each([
		["firered-leafgreen", 35, 95],
		["heartgold-soulsilver", 35, 95],
		["black-white", 50, 100],
		["omega-ruby-alpha-sapphire", 50, 100],
		["sun-moon", 40, 100],
		["champions", 40, 100],
	])("shows Tackle in %s as %i power, %i accuracy", (game, power, accuracy) => {
		const shown = resolveMoveForGame("tackle", tackle, game);
		expect([shown.power, shown.accuracy, shown.pp]).toEqual([power, accuracy, 35]);
	});

	// Both changes fall inside a generation, between two of its tabs.
	it("dates a change by game, not generation: Hypnosis in Platinum, Absorb in Let's Go", () => {
		const hypnosis: MoveDetail = {
			...detail("status"), type: "psychic", accuracy: 60,
			pastValues: [before("diamond-pearl", { accuracy: 60 }), before("platinum", { accuracy: 70 })],
		};
		const accuracyIn = (game: string) => resolveMoveForGame("hypnosis", hypnosis, game).accuracy;
		expect(["emerald", "diamond-pearl", "platinum"].map(accuracyIn)).toEqual([60, 70, 60]);

		const absorb: MoveDetail = {
			...detail("special"), type: "grass", power: 20, accuracy: 100,
			pastValues: [before("lets-go-pikachu-lets-go-eevee", { power: 20 }), before("sword-shield", { power: 40 })],
		};
		const powerIn = (game: string) => resolveMoveForGame("absorb", absorb, game).power;
		expect(["ultra-sun-ultra-moon", "lets-go-pikachu-lets-go-eevee", "sword-shield"].map(powerIn)).toEqual([20, 40, 20]);
	});

	it("shows a move's old type: Charm Normal before X/Y, Curse unknown before Black/White", () => {
		const charm: MoveDetail = { ...detail("status"), type: "fairy", pastValues: [before("x-y", { type: "normal" })] };
		const curse: MoveDetail = { ...detail("status"), type: "ghost", pastValues: [before("black-white", { type: "unknown" })] };
		const typeIn = (name: string, move: MoveDetail) => (game: string) => resolveMoveForGame(name, move, game).type;
		expect(["emerald", "black-2-white-2", "x-y"].map(typeIn("charm", charm))).toEqual(["normal", "normal", "fairy"]);
		expect(["emerald", "heartgold-soulsilver", "black-white"].map(typeIn("curse", curse))).toEqual(["unknown", "unknown", "ghost"]);
	});

	it("ignores a change made before every game with a tab: Bite, Normal until Gold/Silver", () => {
		const bite: MoveDetail = { ...detail("physical"), type: "dark", pastValues: [before("gold-silver", { type: "normal" })] };
		expect(resolveMoveForGame("bite", bite, "firered-leafgreen").type).toBe("dark");
	});

	it("reads a change dated to a game this build does not know as later than every game it does", () => {
		const changed: MoveDetail = { ...detail("physical"), power: 90, pastValues: [before("a-game-not-out-yet", { power: 80 })] };
		expect(resolveMoveForGame("tackle", changed, "champions").power).toBe(80);
	});

	// Current values from PokeAPI. The made-up later change checks that the
	// exception wins over an era value too.
	it.each<[string, MoveCategory, number | null, string, number | null]>([
		["spikes", "status", null, "legends-arceus", 40],
		["stealth-rock", "status", null, "legends-arceus", 40],
		["double-hit", "physical", 35, "legends-arceus", null],
		["dark-void", "status", null, "legends-za", 60],
	])("gives %s (%s, power %s now) its power in %s: %s", (name, category, power, game, shown) => {
		const now: MoveDetail = { ...detail(category), power };
		const changedSince: MoveDetail = { ...now, pastValues: [before("champions", { power: 999 })] };
		expect(resolveMoveForGame(name, now, game).power).toBe(shown);
		expect(resolveMoveForGame(name, changedSince, game).power).toBe(shown);
		expect(resolveMoveForGame(name, now, "sword-shield").power).toBe(power);
	});

	it("leaves Water Shuriken's power alone where its category is an exception", () => {
		const shuriken: MoveDetail = { ...detail("special"), type: "water", power: 15, accuracy: 100 };
		expect(resolveMoveForGame("water-shuriken", shuriken, "x-y")).toEqual({
			type: "water", category: "physical", power: 15, accuracy: 100, pp: 20,
		});
	});
});

describe("VERSION_GROUP_RELEASE_ORDER", () => {
	it("dates every game the move table has a tab for, once", () => {
		expect(MOVE_VERSION_GROUPS.filter((group) => !VERSION_GROUP_RELEASE_ORDER.includes(group))).toEqual([]);
		expect(new Set(VERSION_GROUP_RELEASE_ORDER).size).toBe(VERSION_GROUP_RELEASE_ORDER.length);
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
