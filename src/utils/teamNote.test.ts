import { describe, expect, it } from "vitest";
import { appendTeamMember, describeTeamWarning, newTeamPath, startTeam, teamFolderPath, labelTeams, readTeamNote, replaceTeamMember, setTeamGeneration, type TeamNote } from "./teamNote";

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

describe("appendTeamMember", () => {
	it("adds the name at the end, after the members already there", () => {
		const fm: Record<string, unknown> = { pokedex: "team", generation: 1, members: ["pikachu", "bulbasaur"] };
		appendTeamMember(fm, "squirtle");
		expect(fm.members).toEqual(["pikachu", "bulbasaur", "squirtle"]);
	});

	it("adds a duplicate as a slot of its own", () => {
		const fm: Record<string, unknown> = { members: ["pikachu"] };
		appendTeamMember(fm, "pikachu");
		expect(fm.members).toEqual(["pikachu", "pikachu"]);
	});

	it("keeps every entry as written, maps and hand-written spellings included", () => {
		const fm: Record<string, unknown> = { members: [" Pikachu ", { name: "eevee", ability: "adaptability" }, null] };
		appendTeamMember(fm, "rattata-alola");
		expect(fm.members).toEqual([" Pikachu ", { name: "eevee", ability: "adaptability" }, null, "rattata-alola"]);
	});

	it("touches no other property", () => {
		const fm: Record<string, unknown> = { pokedex: "Team", generation: "4", tags: ["rain"], members: [] };
		appendTeamMember(fm, "ludicolo");
		expect(fm).toEqual({ pokedex: "Team", generation: "4", tags: ["rain"], members: ["ludicolo"] });
	});

	it("starts the list when members is missing or empty", () => {
		const missing: Record<string, unknown> = { pokedex: "team" };
		appendTeamMember(missing, "pikachu");
		expect(missing).toEqual({ pokedex: "team", members: ["pikachu"] });
		const nulled: Record<string, unknown> = { members: null };
		appendTeamMember(nulled, "pikachu");
		expect(nulled.members).toEqual(["pikachu"]);
	});

	it("refuses to replace a members value that isn't a list", () => {
		const fm: Record<string, unknown> = { members: "pikachu, eevee" };
		expect(() => appendTeamMember(fm, "squirtle")).toThrow("members isn't a list");
		expect(fm.members).toBe("pikachu, eevee");
	});
});

describe("replaceTeamMember", () => {
	it("rewrites that slot's entry in place, order kept", () => {
		const fm: Record<string, unknown> = { pokedex: "team", generation: 1, members: ["bulbasaur", "pikachu", "squirtle"] };
		replaceTeamMember(fm, 1, "pikachu", "raichu");
		expect(fm.members).toEqual(["bulbasaur", "raichu", "squirtle"]);
	});

	it("changes only the slot given when the same Pokémon is there twice", () => {
		const fm: Record<string, unknown> = { members: ["pikachu", "eevee", "pikachu"] };
		replaceTeamMember(fm, 2, "pikachu", "raichu");
		expect(fm.members).toEqual(["pikachu", "eevee", "raichu"]);
	});

	it("counts slots as the team reads them: a skipped entry takes none", () => {
		const fm: Record<string, unknown> = { members: [null, "pikachu", 42, "eevee"] };
		replaceTeamMember(fm, 1, "eevee", "vaporeon");
		expect(fm.members).toEqual([null, "pikachu", 42, "vaporeon"]);
	});

	it("keeps a map entry's other keys", () => {
		const fm: Record<string, unknown> = { members: [{ name: "eevee", ability: "adaptability", moves: ["bite"] }] };
		replaceTeamMember(fm, 0, "eevee", "umbreon");
		expect(fm.members).toEqual([{ name: "umbreon", ability: "adaptability", moves: ["bite"] }]);
	});

	it("writes the canonical name over a hand-written spelling, and touches no other property", () => {
		const fm: Record<string, unknown> = { pokedex: "Team", generation: "4", tags: ["rain"], members: [" Rattata-Alola "] };
		replaceTeamMember(fm, 0, "rattata-alola", "raticate-alola");
		expect(fm).toEqual({ pokedex: "Team", generation: "4", tags: ["rain"], members: ["raticate-alola"] });
	});

	it("refuses when the slot no longer holds the member the card showed", () => {
		const fm: Record<string, unknown> = { members: ["eevee", "pikachu"] };
		expect(() => replaceTeamMember(fm, 0, "pikachu", "raichu")).toThrow("slot 1 has changed since it was shown");
		expect(() => replaceTeamMember(fm, 2, "pikachu", "raichu")).toThrow("slot 3 has changed since it was shown");
		expect(fm.members).toEqual(["eevee", "pikachu"]);
		const notAList: Record<string, unknown> = { members: "pikachu" };
		expect(() => replaceTeamMember(notAList, 0, "pikachu", "raichu")).toThrow("members isn't a list");
		expect(notAList.members).toBe("pikachu");
	});
});

describe("new team", () => {
	it("is New team in the team folder when that name is free", () => {
		expect(newTeamPath("Pokédex teams", () => false)).toBe("Pokédex teams/New team.md");
	});

	it("numbers the name on a collision, from 1, skipping every taken one", () => {
		const taken = new Set(["Pokédex teams/New team.md", "Pokédex teams/New team 1.md", "Pokédex teams/New team 2.md"]);
		expect(newTeamPath("Pokédex teams", (path) => taken.has(path))).toBe("Pokédex teams/New team 3.md");
	});

	it("goes at the vault root when the folder setting is empty", () => {
		expect(newTeamPath("", (path) => path === "New team.md")).toBe("New team 1.md");
	});

	it("reads the folder setting leniently: slashes and spaces at the ends dropped, doubled slashes collapsed", () => {
		expect(teamFolderPath("Pokédex teams/")).toBe("Pokédex teams");
		expect(teamFolderPath(" /Games//Teams/ ")).toBe("Games/Teams");
		expect(teamFolderPath("/")).toBe("");
		expect(newTeamPath("Pokédex teams/", () => false)).toBe("Pokédex teams/New team.md");
	});

	it("starts a team at the given generation with no members, keeping what the note already has", () => {
		const fm: Record<string, unknown> = { tags: ["draft"] };
		startTeam(fm, 3);
		expect(fm).toEqual({ tags: ["draft"], pokedex: "team", generation: 3, members: [] });
	});

	it("reads back as a team at that generation, and takes a first member", () => {
		const fm: Record<string, unknown> = {};
		startTeam(fm, 9);
		appendTeamMember(fm, "sprigatito");
		const team = readTeamNote({ path: "Pokédex teams/New team.md", basename: "New team", folder: "Pokédex teams" }, fm);
		expect(team?.generation).toBe(9);
		expect(team?.members).toEqual(["sprigatito"]);
		expect(team?.warnings).toEqual([]);
	});
});
