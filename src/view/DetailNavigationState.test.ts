import { describe, expect, it } from "vitest";
import { DetailNavigationState, parseNavRecord } from "./DetailNavigationState";

describe("DetailNavigationState", () => {
	it("starts on the table", () => {
		expect(new DetailNavigationState().getState()).toEqual({ screen: "table", pokemonId: null });
	});

	it("a Pokemon record opens it at the top, saving the table's scroll", () => {
		const nav = new DetailNavigationState();
		expect(nav.setState({ screen: "detail", pokemonId: 4 }, 42)).toEqual({ kind: "reset" });
		expect(nav.screen).toBe("detail");
		expect(nav.selectedId).toBe(4);
		expect(nav.getState()).toEqual({ screen: "detail", pokemonId: 4 });
	});

	it("a table record restores the scroll saved on leaving the table", () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "detail", pokemonId: 4 }, 42);
		expect(nav.setState({ screen: "table", pokemonId: null }, 900)).toEqual({ kind: "restore", top: 42 });
		expect(nav.getState()).toEqual({ screen: "table", pokemonId: null });
	});

	it("moving between Pokemon does not overwrite the saved table scroll with detail's own", () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "detail", pokemonId: 4 }, 42);
		expect(nav.setState({ screen: "detail", pokemonId: 5 }, 999)).toEqual({ kind: "reset" });
		expect(nav.setState({ screen: "table", pokemonId: null }, 0)).toEqual({ kind: "restore", top: 42 });
	});

	it("the record already showing is no change, so it adds no history entry", () => {
		const nav = new DetailNavigationState();
		expect(nav.setState({ screen: "table", pokemonId: null }, 10)).toEqual({ kind: "none" });
		nav.setState({ screen: "detail", pokemonId: 4 }, 10);
		expect(nav.setState({ screen: "detail", pokemonId: 4 }, 0)).toEqual({ kind: "none" });
	});

	it('"Back to list" produces a table record', () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "detail", pokemonId: 4 }, 0);
		expect(nav.backToTable()).toEqual({ screen: "table", pokemonId: null });
	});
});

describe("parseNavRecord", () => {
	it("accepts the records getState writes", () => {
		expect(parseNavRecord({ screen: "table", pokemonId: null })).toEqual({ screen: "table", pokemonId: null });
		expect(parseNavRecord({ screen: "detail", pokemonId: 25 })).toEqual({ screen: "detail", pokemonId: 25 });
	});

	it("reads a table record whatever its pokemonId", () => {
		expect(parseNavRecord({ screen: "table" })).toEqual({ screen: "table", pokemonId: null });
	});

	it("rejects state that is not a record (an empty restore, a Pokemon record without a valid id)", () => {
		expect(parseNavRecord({})).toBeNull();
		expect(parseNavRecord(undefined)).toBeNull();
		expect(parseNavRecord({ screen: "detail", pokemonId: null })).toBeNull();
		expect(parseNavRecord({ screen: "detail", pokemonId: "25" })).toBeNull();
		expect(parseNavRecord({ screen: "detail", pokemonId: 2.5 })).toBeNull();
		expect(parseNavRecord({ screen: "detail", pokemonId: 0 })).toBeNull();
	});
});

describe("DetailNavigationState team records", () => {
	it("the team list opens at the top, saving the table's scroll, and the table restores it", () => {
		const nav = new DetailNavigationState();
		expect(nav.setState({ screen: "teams" }, 42)).toEqual({ kind: "reset" });
		expect(nav.screen).toBe("teams");
		expect(nav.getState()).toEqual({ screen: "teams" });
		expect(nav.setState({ screen: "table", pokemonId: null }, 0)).toEqual({ kind: "restore", top: 42 });
	});

	it("a team record opens that team, keyed by its note's path", () => {
		const nav = new DetailNavigationState();
		expect(nav.setState({ screen: "team", teamPath: "Teams/Rain.md" }, 0)).toEqual({ kind: "reset" });
		expect(nav.screen).toBe("team");
		expect(nav.teamPath).toBe("Teams/Rain.md");
		expect(nav.getState()).toEqual({ screen: "team", teamPath: "Teams/Rain.md" });
	});

	it("another team is a change; the team already showing is not", () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "team", teamPath: "Teams/Rain.md" }, 0);
		expect(nav.setState({ screen: "team", teamPath: "Teams/Rain.md" }, 0)).toEqual({ kind: "none" });
		expect(nav.setState({ screen: "team", teamPath: "Old/Rain.md" }, 0)).toEqual({ kind: "reset" });
		expect(nav.setState({ screen: "teams" }, 0)).toEqual({ kind: "reset" });
		expect(nav.setState({ screen: "teams" }, 0)).toEqual({ kind: "none" });
	});

	it("leaving a team for a Pokemon or the table forgets the team", () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "team", teamPath: "Teams/Rain.md" }, 0);
		nav.setState({ screen: "detail", pokemonId: 25 }, 0);
		expect(nav.teamPath).toBeNull();
		expect(nav.getState()).toEqual({ screen: "detail", pokemonId: 25 });
	});

	it("the team screens never overwrite the table's saved scroll", () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "teams" }, 42);
		nav.setState({ screen: "team", teamPath: "Rain.md" }, 700);
		nav.setState({ screen: "detail", pokemonId: 4 }, 900);
		expect(nav.setState({ screen: "table", pokemonId: null }, 0)).toEqual({ kind: "restore", top: 42 });
	});

	it('"Teams" produces a team-list record', () => {
		const nav = new DetailNavigationState();
		nav.setState({ screen: "team", teamPath: "Rain.md" }, 0);
		expect(nav.backToTeams()).toEqual({ screen: "teams" });
	});
});

describe("parseNavRecord team records", () => {
	it("accepts the team records getState writes", () => {
		expect(parseNavRecord({ screen: "teams" })).toEqual({ screen: "teams" });
		expect(parseNavRecord({ screen: "team", teamPath: "Teams/Rain.md" })).toEqual({ screen: "team", teamPath: "Teams/Rain.md" });
	});

	it("drops the fields a team-list record does not have", () => {
		expect(parseNavRecord({ screen: "teams", pokemonId: 4, teamPath: "Rain.md" })).toEqual({ screen: "teams" });
	});

	it("rejects a team record without a path", () => {
		expect(parseNavRecord({ screen: "team" })).toBeNull();
		expect(parseNavRecord({ screen: "team", teamPath: "" })).toBeNull();
		expect(parseNavRecord({ screen: "team", teamPath: 4 })).toBeNull();
	});
});
