import { describe, expect, it } from "vitest";
import { findMove } from "./moveNames";
import { moveRoles, TEAM_ROLES } from "./moveRoles";

describe("moveRoles", () => {
	it("names every move as PokeAPI does", () => {
		const names = TEAM_ROLES.flatMap((role) => role.moves.map((m) => (typeof m === "string" ? m : m.move)));
		expect(names.filter((name) => findMove(name)?.name !== name)).toEqual([]);
	});

	it("gives a move every role it plays, and none to a plain attack", () => {
		expect(moveRoles("tidy-up", 9)).toEqual(["removal", "setup"]);
		expect(moveRoles("stealth-rock", 4)).toEqual(["hazard"]);
		expect(moveRoles("earthquake", 4)).toEqual([]);
	});

	it("dates a move that changed what it does", () => {
		expect(moveRoles("defog", 5)).toEqual([]);
		expect(moveRoles("defog", 6)).toEqual(["removal"]);
		expect(moveRoles("teleport", 7)).toEqual([]);
		expect(moveRoles("teleport", 8)).toEqual(["pivot"]);
	});
});
