import { describe, expect, it } from "vitest";
import { describeTeamWarning, labelTeams, readTeamNote, setTeamGeneration, type TeamNote } from "./teamNote";

const file = (path: string) => {
	const parts = path.split("/");
	const base = parts[parts.length - 1].replace(/\.md$/, "");
	return { path, basename: base, folder: parts.length > 1 ? parts[parts.length - 2] : "" };
};
const read = (frontmatter: unknown, path = "Teams/Rain.md") => readTeamNote(file(path), frontmatter);
const warnings = (team: TeamNote | null) => (team?.warnings ?? []).map(describeTeamWarning);

describe("readTeamNote", () => {
	it("reads a team: the file name is its name, members in order", () => {
		const team = read({ pokedex: "team", generation: 4, members: ["pelipper", "kingdra", "ludicolo"] });
		expect(team).toEqual({
			path: "Teams/Rain.md",
			name: "Rain",
			folder: "Teams",
			generation: 4,
			members: ["pelipper", "kingdra", "ludicolo"],
			warnings: [],
		});
	});

	it("recognises pokedex: team leniently, and nothing else", () => {
		expect(read({ pokedex: "  Team " })).not.toBeNull();
		expect(read({ pokedex: "TEAM" })).not.toBeNull();
		expect(read({ pokedex: "teams" })).toBeNull();
		expect(read({ pokedex: ["team"] })).toBeNull();
		expect(read({ generation: 4, members: ["pikachu"] })).toBeNull();
		expect(read(null)).toBeNull();
		expect(read(undefined)).toBeNull();
	});

	it("reads member names leniently: trimmed, any case", () => {
		expect(read({ pokedex: "team", members: ["  Pikachu ", "RATTATA-ALOLA"] })?.members).toEqual(["pikachu", "rattata-alola"]);
	});

	it("keeps duplicates, each in its own slot", () => {
		expect(read({ pokedex: "team", members: ["pikachu", "eevee", "pikachu"] })?.members).toEqual(["pikachu", "eevee", "pikachu"]);
	});

	it("reads a member written as a map by its name", () => {
		expect(read({ pokedex: "team", members: [{ name: "Gengar", moves: ["shadow-ball"] }] })?.members).toEqual(["gengar"]);
	});

	it("has no members when members is missing or empty, with no warning", () => {
		for (const fm of [{ pokedex: "team", generation: 1 }, { pokedex: "team", generation: 1, members: [] }, { pokedex: "team", generation: 1, members: null }]) {
			const team = read(fm);
			expect(team?.members).toEqual([]);
			expect(warnings(team)).toEqual([]);
		}
	});

	it("keeps every member past six and warns", () => {
		const members = ["a", "b", "c", "d", "e", "f", "g"];
		const team = read({ pokedex: "team", generation: 1, members });
		expect(team?.members).toEqual(members);
		expect(warnings(team)).toEqual(["7 of 6 members"]);
	});

	it("skips an empty or non-text entry with a warning naming its place", () => {
		const team = read({ pokedex: "team", generation: 1, members: ["pikachu", "", null, 25, { moves: [] }, "  ", "eevee"] });
		expect(team?.members).toEqual(["pikachu", "eevee"]);
		expect(warnings(team)).toEqual([
			"Entry 2 skipped: it's empty",
			"Entry 3 skipped: it's empty",
			"Entry 4 skipped: it isn't a name",
			"Entry 5 skipped: it isn't a name",
			"Entry 6 skipped: it's empty",
		]);
	});

	it("counts over six on the members kept, not the entries written", () => {
		const team = read({ pokedex: "team", generation: 1, members: ["a", "b", "c", "d", "e", "f", ""] });
		expect(warnings(team)).toEqual(["Entry 7 skipped: it's empty"]);
	});

	it("warns when members is not a list, and reads no members", () => {
		const team = read({ pokedex: "team", generation: 1, members: "pikachu" });
		expect(team?.members).toEqual([]);
		expect(warnings(team)).toEqual(["members isn't a list"]);
	});

	it("reads a generation written as a number or a numeric string", () => {
		expect(read({ pokedex: "team", generation: 9 })?.generation).toBe(9);
		expect(read({ pokedex: "team", generation: " 3 " })?.generation).toBe(3);
	});

	it("never guesses a missing generation, and does not warn about it in text", () => {
		const team = read({ pokedex: "team" });
		expect(team?.generation).toBeNull();
		expect(warnings(team)).toEqual([]);
	});

	it("quotes an invalid generation in its warning", () => {
		const cases: [unknown, string][] = [
			["one", 'generation: "one" isn\'t a generation'],
			[10, "generation: 10 isn't a generation"],
			[0, "generation: 0 isn't a generation"],
			[2.5, "generation: 2.5 isn't a generation"],
			["", 'generation: "" isn\'t a generation'],
			[true, "generation: true isn't a generation"],
			[[4], "generation: [4] isn't a generation"],
		];
		for (const [generation, text] of cases) {
			const team = read({ pokedex: "team", generation });
			expect(team?.generation).toBeNull();
			expect(warnings(team)).toEqual([text]);
		}
	});
});

describe("setTeamGeneration", () => {
	it("changes only generation, leaving every other property as written", () => {
		const fm: Record<string, unknown> = {
			pokedex: "Team",
			generation: "one",
			members: ["  Pikachu ", { name: "gengar", moves: ["shadow-ball"] }],
			tags: ["games"],
			game: "yellow",
		};
		setTeamGeneration(fm, 2);
		expect(fm).toEqual({
			pokedex: "Team",
			generation: 2,
			members: ["  Pikachu ", { name: "gengar", moves: ["shadow-ball"] }],
			tags: ["games"],
			game: "yellow",
		});
	});

	it("adds generation to a team that had none", () => {
		const fm: Record<string, unknown> = { pokedex: "team", members: [] };
		setTeamGeneration(fm, 5);
		expect(fm).toEqual({ pokedex: "team", members: [], generation: 5 });
	});
});

describe("labelTeams", () => {
	const team = (path: string, generation: number | null = 1): TeamNote => read({ pokedex: "team", generation }, path)!;

	it("lists teams by name", () => {
		expect(labelTeams([team("b/Sun.md"), team("a/Rain.md"), team("Team 10.md"), team("Team 9.md")]).map((t) => t.label))
			.toEqual(["Rain", "Sun", "Team 9", "Team 10"]);
	});

	it("names the parent folder after two teams sharing a name", () => {
		const labels = labelTeams([team("Old/Rain.md"), team("New/Rain.md"), team("Sun.md")]).map((t) => [t.team.path, t.label]);
		expect(labels).toEqual([["New/Rain.md", "Rain · New"], ["Old/Rain.md", "Rain · Old"], ["Sun.md", "Sun"]]);
	});

	it("leaves a vault-root team's name bare beside a same-named team in a folder", () => {
		expect(labelTeams([team("Rain.md"), team("Old/Rain.md")]).map((t) => t.label)).toEqual(["Rain", "Rain · Old"]);
	});
});
