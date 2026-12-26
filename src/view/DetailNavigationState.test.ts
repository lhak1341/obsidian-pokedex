import { describe, expect, it } from "vitest";
import { DetailNavigationState, parseNavRecord, teamScreenOutcome } from "./DetailNavigationState";
import { TeamRenames } from "./TeamRenames";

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

describe("DetailNavigationState team renames", () => {
	it("a team record made before a rename opens the renamed team", () => {
		const renames = new TeamRenames();
		const nav = new DetailNavigationState(renames);
		renames.record("Teams/Rain.md", "Teams/Storm.md");
		expect(nav.setState({ screen: "team", teamPath: "Teams/Rain.md" }, 0)).toEqual({ kind: "reset" });
		expect(nav.teamPath).toBe("Teams/Storm.md");
		expect(nav.getState()).toEqual({ screen: "team", teamPath: "Teams/Storm.md" });
	});

	it("follows chained renames and moves", () => {
		const renames = new TeamRenames();
		renames.record("Rain.md", "Teams/Rain.md");
		renames.record("Teams/Rain.md", "Teams/Storm.md");
		renames.record("Teams/Storm.md", "Old/Storm.md");
		const nav = new DetailNavigationState(renames);
		nav.setState({ screen: "team", teamPath: "Rain.md" }, 0);
		expect(nav.teamPath).toBe("Old/Storm.md");
	});

	it("a note renamed back to an old path is found there again, not sent round the loop", () => {
		const renames = new TeamRenames();
		renames.record("Rain.md", "Storm.md");
		renames.record("Storm.md", "Rain.md");
		const nav = new DetailNavigationState(renames);
		nav.setState({ screen: "team", teamPath: "Storm.md" }, 0);
		expect(nav.teamPath).toBe("Rain.md");
		nav.setState({ screen: "team", teamPath: "Rain.md" }, 0);
		expect(nav.teamPath).toBe("Rain.md");
	});

	it("an entry for the renamed team, stepped back to while it shows, is no change", () => {
		const renames = new TeamRenames();
		const nav = new DetailNavigationState(renames);
		nav.setState({ screen: "team", teamPath: "Storm.md" }, 0);
		renames.record("Rain.md", "Storm.md");
		expect(nav.setState({ screen: "team", teamPath: "Rain.md" }, 0)).toEqual({ kind: "none" });
	});

	it("the open team follows a rename in place", () => {
		const renames = new TeamRenames();
		const nav = new DetailNavigationState(renames);
		nav.setState({ screen: "team", teamPath: "Rain.md" }, 0);
		renames.record("Rain.md", "Storm.md");
		expect(nav.followRenames()).toBe(true);
		expect(nav.getState()).toEqual({ screen: "team", teamPath: "Storm.md" });
		expect(nav.followRenames()).toBe(false);
	});

	it("a rename of another note leaves the open team and other screens alone", () => {
		const renames = new TeamRenames();
		const nav = new DetailNavigationState(renames);
		nav.setState({ screen: "team", teamPath: "Rain.md" }, 0);
		renames.record("Sun.md", "Drought.md");
		expect(nav.followRenames()).toBe(false);
		expect(nav.teamPath).toBe("Rain.md");
		nav.setState({ screen: "detail", pokemonId: 4 }, 0);
		renames.record("Rain.md", "Storm.md");
		expect(nav.followRenames()).toBe(false);
		expect(nav.getState()).toEqual({ screen: "detail", pokemonId: 4 });
	});

	it("a new note at a path renamed away from opens itself, not the renamed team", () => {
		const renames = new TeamRenames();
		renames.record("Teams/New team.md", "Teams/Rain.md");
		renames.arrived("Teams/New team.md");
		const nav = new DetailNavigationState(renames);
		nav.setState({ screen: "team", teamPath: "Teams/New team.md" }, 0);
		expect(nav.teamPath).toBe("Teams/New team.md");
		nav.setState({ screen: "team", teamPath: "Teams/Rain.md" }, 0);
		expect(nav.teamPath).toBe("Teams/Rain.md");
	});

	it("every leaf sharing the session's renames resolves the same entry", () => {
		const renames = new TeamRenames();
		renames.record("Rain.md", "Storm.md");
		const later = new DetailNavigationState(renames);
		later.setState({ screen: "team", teamPath: "Rain.md" }, 0);
		expect(later.teamPath).toBe("Storm.md");
	});
});

describe("teamScreenOutcome", () => {
	it("opens a path that is a team note", () => {
		expect(teamScreenOutcome("Teams/Rain.md", () => "team")).toEqual({ kind: "open" });
	});

	it("a path with no note is a deleted team, named by its file name", () => {
		expect(teamScreenOutcome("Teams/Rain.md", () => "missing")).toEqual({ kind: "deleted", name: "Rain" });
	});

	it("a note without pokedex: team is no longer a team, named by its file name", () => {
		expect(teamScreenOutcome("Old/Rain.v2.md", () => "not-a-team")).toEqual({ kind: "not-a-team", name: "Rain.v2" });
	});

	it("asks about the path given, so a note restored to it opens again", () => {
		const asked: string[] = [];
		let restored = false;
		const status = (path: string) => {
			asked.push(path);
			return restored ? "team" as const : "missing" as const;
		};
		expect(teamScreenOutcome("Rain.md", status).kind).toBe("deleted");
		restored = true;
		expect(teamScreenOutcome("Rain.md", status)).toEqual({ kind: "open" });
		expect(asked).toEqual(["Rain.md", "Rain.md"]);
	});
});
