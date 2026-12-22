import { describe, expect, it } from "vitest";
import {
	appendTeamMember,
	describeTeamWarning,
	hasAbilities,
	newTeamPath,
	startTeam,
	teamFolderPath,
	labelTeams,
	readTeamNote,
	addTeamMemberMove,
	removeTeamMember,
	removeTeamMemberMove,
	renamedTeamPath,
	restoreTeamMember,
	swapTeamMember,
	unswapTeamMember,
	replaceTeamMember,
	replaceTeamMemberMove,
	setTeamMemberAbility,
	setTeamMemberItem,
	setTeamGame,
	setTeamGeneration,
	teamGame,
	teamGames,
	type TeamNote,
} from "./teamNote";

const file = (path: string) => {
	const parts = path.split("/");
	const base = parts[parts.length - 1].replace(/\.md$/, "");
	return { path, basename: base, folder: parts.length > 1 ? parts[parts.length - 2] : "" };
};
const read = (frontmatter: unknown, path = "Teams/Rain.md") => readTeamNote(file(path), frontmatter);
const warnings = (team: TeamNote | null) => (team?.warnings ?? []).map(describeTeamWarning);
const names = (team: TeamNote | null) => team?.members.map((m) => m.name);
const bare = (name: string) => ({ name, ability: null, item: null, moves: [] });

describe("readTeamNote", () => {
	it("reads a team: the file name is its name, members in order", () => {
		const team = read({ pokedex: "team", generation: 4, members: ["pelipper", "kingdra", "ludicolo"] });
		expect(team).toEqual({
			path: "Teams/Rain.md",
			name: "Rain",
			folder: "Teams",
			generation: 4,
			game: null,
			members: ["pelipper", "kingdra", "ludicolo"].map(bare),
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
		expect(names(read({ pokedex: "team", members: ["  Pikachu ", "RATTATA-ALOLA"] }))).toEqual(["pikachu", "rattata-alola"]);
	});

	it("keeps duplicates, each in its own slot", () => {
		expect(names(read({ pokedex: "team", members: ["pikachu", "eevee", "pikachu"] }))).toEqual(["pikachu", "eevee", "pikachu"]);
	});

	it("reads a member written as a map: its name, ability, item and moves, leniently", () => {
		const team = read({
			pokedex: "team",
			generation: 9,
			members: [{ name: "Gengar", ability: " Cursed-Body ", item: "Life-Orb", moves: [" Shadow-Ball", "SLUDGE-BOMB"], nickname: "Boo" }],
		});
		expect(team?.members).toEqual([{ name: "gengar", ability: "cursed-body", item: "life-orb", moves: ["shadow-ball", "sludge-bomb"] }]);
		expect(warnings(team)).toEqual([]);
	});

	it("reads a map with only a name, or an empty moves list, as a member with nothing set", () => {
		const team = read({ pokedex: "team", members: [{ name: "eevee" }, { name: "pikachu", moves: [], ability: null }] });
		expect(team?.members).toEqual([bare("eevee"), bare("pikachu")]);
	});

	it("keeps more than four moves, and warns", () => {
		const team = read({ pokedex: "team", generation: 9, members: [{ name: "mew", moves: ["surf", "fly", "cut", "strength", "flash"] }] });
		expect(team?.members[0]?.moves).toEqual(["surf", "fly", "cut", "strength", "flash"]);
		expect(warnings(team)).toEqual(["mew has 5 of 4 moves"]);
	});

	it("skips an empty or non-text move with a warning, and warns when moves isn't a list", () => {
		const team = read({ pokedex: "team", generation: 9, members: ["pikachu", { name: "mew", moves: ["surf", "", 3, "fly"] }, { name: "eevee", moves: "bite" }] });
		expect(team?.members.map((m) => m.moves)).toEqual([[], ["surf", "fly"], []]);
		expect(warnings(team)).toEqual(["Entry 2, move 2 skipped: it's empty", "Entry 2, move 3 skipped: it isn't a name", "Entry 3: moves isn't a list"]);
	});

	it("has no members when members is missing or empty, with no warning", () => {
		for (const fm of [{ pokedex: "team", generation: 1 }, { pokedex: "team", generation: 1, members: [] }, { pokedex: "team", generation: 1, members: null }]) {
			const team = read(fm);
			expect(names(team)).toEqual([]);
			expect(warnings(team)).toEqual([]);
		}
	});

	it("keeps every member past six and warns", () => {
		const members = ["a", "b", "c", "d", "e", "f", "g"];
		const team = read({ pokedex: "team", generation: 1, members });
		expect(names(team)).toEqual(members);
		expect(warnings(team)).toEqual(["7 of 6 members"]);
	});

	it("skips an empty or non-text entry with a warning naming its place", () => {
		const team = read({ pokedex: "team", generation: 1, members: ["pikachu", "", null, 25, { moves: [] }, "  ", "eevee"] });
		expect(names(team)).toEqual(["pikachu", "eevee"]);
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
		expect(names(team)).toEqual([]);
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
	it("changes generation and resets game, leaving every other property as written", () => {
		const fm: Record<string, unknown> = {
			pokedex: "Team",
			generation: "one",
			members: ["  Pikachu ", { name: "gengar", moves: ["shadow-ball"] }],
			tags: ["games"],
			game: "emerald",
		};
		setTeamGeneration(fm, 4);
		expect(fm).toEqual({
			pokedex: "Team",
			generation: 4,
			members: ["  Pikachu ", { name: "gengar", moves: ["shadow-ball"] }],
			tags: ["games"],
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

describe("removeTeamMember", () => {
	it("takes out that slot's entry only, order kept", () => {
		const fm: Record<string, unknown> = { pokedex: "team", generation: 1, members: ["pikachu", "eevee", "pikachu"] };
		removeTeamMember(fm, 2, "pikachu");
		expect(fm).toEqual({ pokedex: "team", generation: 1, members: ["pikachu", "eevee"] });
	});

	it("counts slots as the team reads them: a skipped entry takes none and stays", () => {
		const fm: Record<string, unknown> = { members: [null, "pikachu", 42, "eevee"] };
		removeTeamMember(fm, 1, "eevee");
		expect(fm.members).toEqual([null, "pikachu", 42]);
	});

	it("leaves an empty list when the last member goes, so the note is still a team", () => {
		const fm: Record<string, unknown> = { pokedex: "team", generation: 1, members: ["pikachu"] };
		removeTeamMember(fm, 0, "pikachu");
		expect(fm.members).toEqual([]);
		expect(names(read(fm))).toEqual([]);
	});

	it("refuses when the slot no longer holds the member the card showed", () => {
		const fm: Record<string, unknown> = { members: ["eevee", "pikachu"] };
		expect(() => removeTeamMember(fm, 0, "pikachu")).toThrow("slot 1 has changed since it was shown");
		expect(fm.members).toEqual(["eevee", "pikachu"]);
	});
});

describe("restoreTeamMember", () => {
	it("undoes a removal exactly: same place, every key as written", () => {
		const members = ["eevee", { name: " Pikachu ", nickname: "Sparky", moves: ["surf"] }, "snorlax"];
		const fm: Record<string, unknown> = { members };
		const removed = removeTeamMember(fm, 1, "pikachu");
		expect(fm.members).toEqual(["eevee", "snorlax"]);
		restoreTeamMember(fm, removed);
		expect(fm.members).toEqual(members);
	});

	it("goes at the end when the list got shorter meanwhile, or is gone", () => {
		const fm: Record<string, unknown> = { members: ["eevee"] };
		restoreTeamMember(fm, { index: 4, entry: "pikachu" });
		expect(fm.members).toEqual(["eevee", "pikachu"]);
		const empty: Record<string, unknown> = { members: null };
		restoreTeamMember(empty, { index: 2, entry: "pikachu" });
		expect(empty.members).toEqual(["pikachu"]);
	});

	it("never replaces a value that isn't a list", () => {
		const fm: Record<string, unknown> = { members: "eevee" };
		expect(() => restoreTeamMember(fm, { index: 0, entry: "pikachu" })).toThrow("members isn't a list");
		expect(fm.members).toBe("eevee");
	});
});

describe("swapTeamMember", () => {
	const members = ["eevee", { name: " Pikachu ", nickname: "Sparky", moves: ["surf"] }, "snorlax"];

	it("puts a fresh member in the slot, and its undo puts the old entry back as written", () => {
		const fm: Record<string, unknown> = { members };
		const removed = swapTeamMember(fm, 1, "pikachu", "steelix");
		expect(fm.members).toEqual(["eevee", "steelix", "snorlax"]);
		unswapTeamMember(fm, removed, "steelix");
		expect(fm.members).toEqual(members);
	});

	it("refuses when the slot no longer holds the member the card showed", () => {
		const fm: Record<string, unknown> = { members };
		expect(() => swapTeamMember(fm, 0, "pikachu", "steelix")).toThrow("slot 1 has changed since it was shown");
		expect(fm.members).toEqual(members);
	});

	it("refuses to undo over a newcomer given moves since, or one moved away", () => {
		const fm: Record<string, unknown> = { members };
		const removed = swapTeamMember(fm, 1, "pikachu", "steelix");
		const edited = ["eevee", { name: "steelix", moves: ["earthquake"] }, "snorlax"];
		fm.members = edited;
		expect(() => unswapTeamMember(fm, removed, "steelix")).toThrow("has changed since");
		expect(fm.members).toEqual(edited);
		fm.members = ["steelix"];
		expect(() => unswapTeamMember(fm, removed, "steelix")).toThrow("has changed since");
	});
});

describe("renamedTeamPath", () => {
	const free = () => false;
	it("keeps the folder and trims the name", () => {
		expect(renamedTeamPath("Pokédex teams/New team.md", "  Sinnoh run ", free)).toBe("Pokédex teams/Sinnoh run.md");
		expect(renamedTeamPath("New team.md", "Rain", free)).toBe("Rain.md");
	});

	it("is the same path for an unchanged name, though that note exists", () => {
		expect(renamedTeamPath("Teams/Rain.md", "Rain", () => true)).toBe("Teams/Rain.md");
	});

	it("refuses a name a note can't have, or one already taken", () => {
		expect(() => renamedTeamPath("Teams/Rain.md", "  ", free)).toThrow("needs a name");
		for (const bad of ["a/b", "a\\b", "a:b", "a?b", "a#b", "a[b", "a]b", "a^b", "a|b"]) {
			expect(() => renamedTeamPath("Teams/Rain.md", bad, free)).toThrow("can't contain");
		}
		expect(() => renamedTeamPath("Teams/Rain.md", ".rain", free)).toThrow("start with a dot");
		expect(() => renamedTeamPath("Teams/Rain.md", "Sun", (p) => p === "Teams/Sun.md")).toThrow("Sun already exists");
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
		expect(names(team)).toEqual(["sprigatito"]);
		expect(team?.warnings).toEqual([]);
	});
});

describe("the team's game", () => {
	it("is missing by default, and the generation's first game stands in", () => {
		const team = read({ pokedex: "team", generation: 4 });
		expect(team?.game).toBeNull();
		expect(team && teamGame(team)).toBe("diamond-pearl");
		expect(warnings(team)).toEqual([]);
	});

	it("reads a game of the team's generation leniently", () => {
		const team = read({ pokedex: "team", generation: 4, game: " Platinum " });
		expect(team?.game).toBe("platinum");
		expect(team && teamGame(team)).toBe("platinum");
		expect(warnings(team)).toEqual([]);
	});

	it("warns about a game from another generation, and uses its own generation's first", () => {
		const team = read({ pokedex: "team", generation: 4, game: "emerald" });
		expect(team?.game).toBe("emerald");
		expect(team && teamGame(team)).toBe("diamond-pearl");
		expect(warnings(team)).toEqual(['game: "emerald" isn\'t a Gen 4 game']);
		expect(warnings(read({ pokedex: "team", generation: 4, game: 3 }))).toEqual(["game: 3 isn't a Gen 4 game"]);
	});

	it("lists each generation's move tabs as its games", () => {
		expect(teamGames(3).map((g) => g.key)).toEqual(["firered-leafgreen", "emerald"]);
		expect(teamGames(9).map((g) => g.label)).toEqual(["S/V", "Legends: Z-A", "Champions"]);
	});

	// The plugin keeps no Gen 1-2 learnsets (no move tabs), so a Gen 1-2 team
	// has no game to pick; its move values are dated at its first release.
	it("has no games to pick on a Gen 1 or 2 team, and dates moves at its first release", () => {
		expect(teamGames(1)).toEqual([]);
		const gen1 = read({ pokedex: "team", generation: 1 });
		expect(gen1 && teamGame(gen1)).toBe("red-blue");
		const gen2 = read({ pokedex: "team", generation: 2, game: "crystal" });
		expect(gen2 && teamGame(gen2)).toBe("gold-silver");
		expect(warnings(gen2)).toEqual(['game: "crystal" is ignored: a Gen 2 team has no game to pick']);
	});

	it("has none without a generation, and never warns then", () => {
		const team = read({ pokedex: "team", game: "emerald" });
		expect(team && teamGame(team)).toBeNull();
		expect(warnings(team)).toEqual([]);
	});

	it("writes only game", () => {
		const fm: Record<string, unknown> = { pokedex: "team", generation: 4, members: ["pikachu"], tags: ["x"] };
		setTeamGame(fm, "platinum");
		expect(fm).toEqual({ pokedex: "team", generation: 4, members: ["pikachu"], tags: ["x"], game: "platinum" });
	});
});

describe("removeTeamMemberMove", () => {
	it("removes the move, keeping the other moves and keys as written", () => {
		const fm: Record<string, unknown> = {
			pokedex: "team",
			tags: ["x"],
			members: ["eevee", { name: "gengar", ability: "levitate", moves: ["Shadow-Ball", "hypnosis"], nickname: "Boo" }],
		};
		removeTeamMemberMove(fm, 1, "gengar", "hypnosis");
		expect(fm).toEqual({
			pokedex: "team",
			tags: ["x"],
			members: ["eevee", { name: "gengar", ability: "levitate", moves: ["Shadow-Ball"], nickname: "Boo" }],
		});
	});

	it("writes a bare name once nothing is set", () => {
		const fm: Record<string, unknown> = { members: [{ name: "gengar", moves: ["hypnosis"] }, { name: "eevee", ability: null, moves: ["bite"] }] };
		removeTeamMemberMove(fm, 0, "gengar", "hypnosis");
		removeTeamMemberMove(fm, 1, "eevee", "bite");
		expect(fm.members).toEqual(["gengar", "eevee"]);
	});

	it("keeps the map when a key it doesn't know is set, or ability or item", () => {
		const fm: Record<string, unknown> = { members: [{ name: "gengar", moves: ["hypnosis"], nickname: "Boo" }, { name: "mew", item: "leftovers", moves: ["surf"] }] };
		removeTeamMemberMove(fm, 0, "gengar", "hypnosis");
		removeTeamMemberMove(fm, 1, "mew", "surf");
		expect(fm.members).toEqual([{ name: "gengar", nickname: "Boo" }, { name: "mew", item: "leftovers" }]);
		const nulled: Record<string, unknown> = { members: [{ name: "gengar", moves: ["hypnosis"], nickname: null }] };
		removeTeamMemberMove(nulled, 0, "gengar", "hypnosis");
		expect(nulled.members).toEqual([{ name: "gengar", nickname: null }]);
	});

	it("removes one copy of a move written twice, in the slot given", () => {
		const fm: Record<string, unknown> = { members: [null, { name: "mew", moves: ["surf", "fly", "surf"] }, { name: "mew", moves: ["surf"] }] };
		removeTeamMemberMove(fm, 0, "mew", "surf");
		expect(fm.members).toEqual([null, { name: "mew", moves: ["fly", "surf"] }, { name: "mew", moves: ["surf"] }]);
	});

	it("refuses when the slot or the move has changed since it was shown", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: ["surf"] }] };
		expect(() => removeTeamMemberMove(fm, 0, "eevee", "surf")).toThrow("slot 1 has changed since it was shown");
		expect(() => removeTeamMemberMove(fm, 0, "mew", "fly")).toThrow("mew no longer has fly");
		expect(fm.members).toEqual([{ name: "mew", moves: ["surf"] }]);
	});
});

describe("addTeamMemberMove", () => {
	it("turns a bare name into a map holding the move, touching nothing else", () => {
		const fm: Record<string, unknown> = { pokedex: "team", tags: ["x"], members: ["eevee", " Pikachu "] };
		addTeamMemberMove(fm, 1, "pikachu", "thunderbolt");
		expect(fm).toEqual({ pokedex: "team", tags: ["x"], members: ["eevee", { name: " Pikachu ", moves: ["thunderbolt"] }] });
	});

	it("appends to a map's moves, keeping its other keys and moves as written", () => {
		const fm: Record<string, unknown> = { members: [null, { name: "gengar", ability: "levitate", moves: ["Shadow-Ball", null], nickname: "Boo" }] };
		addTeamMemberMove(fm, 0, "gengar", "hypnosis");
		expect(fm.members).toEqual([null, { name: "gengar", ability: "levitate", moves: ["Shadow-Ball", null, "hypnosis"], nickname: "Boo" }]);
	});

	it("starts the moves of a map that has none", () => {
		const fm: Record<string, unknown> = { members: [{ name: "gengar", item: "leftovers" }, { name: "mew", moves: null }] };
		addTeamMemberMove(fm, 0, "gengar", "hypnosis");
		addTeamMemberMove(fm, 1, "mew", "surf");
		expect(fm.members).toEqual([{ name: "gengar", item: "leftovers", moves: ["hypnosis"] }, { name: "mew", moves: ["surf"] }]);
	});

	it("stops at four moves, counted as read (an empty entry isn't one)", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: ["surf", "", "fly", "psychic"] }] };
		addTeamMemberMove(fm, 0, "mew", "recover");
		const full = { name: "mew", moves: ["surf", "", "fly", "psychic", "recover"] };
		expect(fm.members).toEqual([full]);
		expect(() => addTeamMemberMove(fm, 0, "mew", "transform")).toThrow("mew already has 4 moves");
		expect(fm.members).toEqual([full]);
	});

	it("refuses a move the member already has, or a slot that has changed", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: [" Surf "] }, "eevee"] };
		expect(() => addTeamMemberMove(fm, 0, "mew", "surf")).toThrow("mew already has surf");
		expect(() => addTeamMemberMove(fm, 1, "pikachu", "surf")).toThrow("slot 2 has changed since it was shown");
		expect(fm.members).toEqual([{ name: "mew", moves: [" Surf "] }, "eevee"]);
	});

	it("never replaces moves that aren't a list", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: "surf" }] };
		expect(() => addTeamMemberMove(fm, 0, "mew", "fly")).toThrow("Entry 1: moves isn't a list");
		expect(fm.members).toEqual([{ name: "mew", moves: "surf" }]);
	});
});

describe("replaceTeamMemberMove", () => {
	it("replaces the move in its place, keeping every other move and key", () => {
		const fm: Record<string, unknown> = {
			pokedex: "team",
			members: ["eevee", { name: "gengar", ability: "levitate", moves: ["Shadow-Ball", "hypnosis", "curse"], nickname: "Boo" }],
		};
		replaceTeamMemberMove(fm, 1, "gengar", "hypnosis", "sludge-bomb");
		expect(fm).toEqual({
			pokedex: "team",
			members: ["eevee", { name: "gengar", ability: "levitate", moves: ["Shadow-Ball", "sludge-bomb", "curse"], nickname: "Boo" }],
		});
	});

	it("replaces one copy of a move written twice", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: ["surf", "fly", "surf"] }] };
		replaceTeamMemberMove(fm, 0, "mew", "surf", "psychic");
		expect(fm.members).toEqual([{ name: "mew", moves: ["psychic", "fly", "surf"] }]);
	});

	it("works on a member already over four moves", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: ["a", "b", "c", "d", "e"] }] };
		replaceTeamMemberMove(fm, 0, "mew", "e", "surf");
		expect(fm.members).toEqual([{ name: "mew", moves: ["a", "b", "c", "d", "surf"] }]);
	});

	it("refuses when the move is gone, the new one is already there, or the slot has changed", () => {
		const fm: Record<string, unknown> = { members: [{ name: "mew", moves: ["surf", "fly"] }] };
		expect(() => replaceTeamMemberMove(fm, 0, "mew", "psychic", "recover")).toThrow("mew no longer has psychic");
		expect(() => replaceTeamMemberMove(fm, 0, "mew", "surf", "fly")).toThrow("mew already has fly");
		expect(() => replaceTeamMemberMove(fm, 0, "eevee", "surf", "recover")).toThrow("slot 1 has changed since it was shown");
		expect(fm.members).toEqual([{ name: "mew", moves: ["surf", "fly"] }]);
	});
});

describe("a hand-written move the call names by its PokeAPI name", () => {
	it("refuses to add a move the note already has in another spelling", () => {
		const fm: Record<string, unknown> = { members: [{ name: "pikachu", moves: ["Thunder Bolt"] }] };
		expect(() => addTeamMemberMove(fm, 0, "pikachu", "thunderbolt")).toThrow("pikachu already has thunderbolt");
		expect(fm.members).toEqual([{ name: "pikachu", moves: ["Thunder Bolt"] }]);
	});

	it("replaces that entry only, the other hand-written moves staying as written", () => {
		const fm: Record<string, unknown> = { members: [{ name: "pikachu", moves: ["Hi Jump Kick", "Thunder Bolt", "Vise Grip"] }] };
		replaceTeamMemberMove(fm, 0, "pikachu", "thunderbolt", "surf");
		expect(fm.members).toEqual([{ name: "pikachu", moves: ["Hi Jump Kick", "surf", "Vise Grip"] }]);
	});

	it("refuses a replace whose new move the note already has in another spelling", () => {
		const fm: Record<string, unknown> = { members: [{ name: "pikachu", moves: ["Thunder Bolt", "surf"] }] };
		expect(() => replaceTeamMemberMove(fm, 0, "pikachu", "surf", "thunderbolt")).toThrow("pikachu already has thunderbolt");
		expect(fm.members).toEqual([{ name: "pikachu", moves: ["Thunder Bolt", "surf"] }]);
	});

	it("removes that entry only", () => {
		const fm: Record<string, unknown> = { members: [{ name: "pikachu", moves: ["Hi Jump Kick", "Thunder Bolt", "Vise Grip"] }] };
		removeTeamMemberMove(fm, 0, "pikachu", "thunderbolt");
		expect(fm.members).toEqual([{ name: "pikachu", moves: ["Hi Jump Kick", "Vise Grip"] }]);
	});

	it("still finds an entry that matches no move by its slug (a Did you mean fix)", () => {
		const fm: Record<string, unknown> = { members: [{ name: "pikachu", moves: ["Thunderbolx", "Vise Grip"] }] };
		replaceTeamMemberMove(fm, 0, "pikachu", "thunderbolx", "thunderbolt");
		expect(fm.members).toEqual([{ name: "pikachu", moves: ["thunderbolt", "Vise Grip"] }]);
		const unknown: Record<string, unknown> = { members: [{ name: "pikachu", moves: ["Thunderbolx", "Vise Grip"] }] };
		removeTeamMemberMove(unknown, 0, "pikachu", "thunderbolx");
		expect(unknown.members).toEqual([{ name: "pikachu", moves: ["Vise Grip"] }]);
	});
});

describe("setTeamMemberAbility", () => {
	it("turns a bare name into a map, keeping every other entry and key as written", () => {
		const fm: Record<string, unknown> = { pokedex: "team", tags: ["x"], members: [" Gengar ", "eevee"] };
		setTeamMemberAbility(fm, 0, "gengar", "levitate");
		expect(fm).toEqual({ pokedex: "team", tags: ["x"], members: [{ name: " Gengar ", ability: "levitate" }, "eevee"] });
	});

	it("replaces a map's ability, keeping its moves and keys", () => {
		const fm: Record<string, unknown> = { members: [{ name: "gengar", ability: "Cursed Body", moves: ["hypnosis"], nickname: "Boo" }] };
		setTeamMemberAbility(fm, 0, "gengar", "levitate");
		expect(fm.members).toEqual([{ name: "gengar", ability: "levitate", moves: ["hypnosis"], nickname: "Boo" }]);
	});

	it("removing the ability writes a bare name once nothing else is set", () => {
		const fm: Record<string, unknown> = { members: [{ name: "gengar", ability: "levitate" }, { name: "mew", ability: "synchronize", moves: ["surf"] }, "eevee"] };
		setTeamMemberAbility(fm, 0, "gengar", null);
		setTeamMemberAbility(fm, 1, "mew", null);
		setTeamMemberAbility(fm, 2, "eevee", null);
		expect(fm.members).toEqual(["gengar", { name: "mew", moves: ["surf"] }, "eevee"]);
	});

	it("refuses when the slot has changed since it was shown", () => {
		const fm: Record<string, unknown> = { members: ["mew"] };
		expect(() => setTeamMemberAbility(fm, 0, "eevee", "run-away")).toThrow("slot 1 has changed since it was shown");
		expect(fm.members).toEqual(["mew"]);
	});
});

describe("a member's ability as read", () => {
	it("reads a name written the way the game prints it as the PokeAPI name", () => {
		const team = read({ pokedex: "team", generation: 4, members: [{ name: "snorlax", ability: "  Thick  Fat " }, { name: "gengar", ability: "levitate" }] });
		expect(team?.members.map((m) => m.ability)).toEqual(["thick-fat", "levitate"]);
	});
});

describe("a member's moves and item as read", () => {
	it("reads names written the way the game prints them as PokeAPI names", () => {
		const team = read({ pokedex: "team", generation: 4, members: [{ name: "electabuzz", item: "Choice Band", moves: ["Thunder Punch", " ice  punch "] }] });
		expect(team?.members[0]?.moves).toEqual(["thunder-punch", "ice-punch"]);
		expect(team?.members[0]?.item).toBe("choice-band");
	});

	// Matched values (CONTEXT.md "Team member") are kept as written: reading
	// a note never rewrites it, which would edit the file and risk a Sync
	// conflict.
	it("leaves the frontmatter exactly as written", () => {
		const written = () => ({
			pokedex: "team",
			generation: 4,
			members: ["pikachu", { name: "Pikachu", ability: "Static", item: "Light Ball", moves: ["Thunder Bolt", "Vise Grip", "Hi Jump Kick", "Thunderbolx", 7] }],
		});
		const fm = written();
		read(fm);
		expect(fm).toEqual(written());
	});

	it("finds a move written the way the game prints it to remove or replace", () => {
		const fm: Record<string, unknown> = { members: [{ name: "electabuzz", moves: ["Thunder Punch", "Ice Punch"] }] };
		removeTeamMemberMove(fm, 0, "electabuzz", "thunder-punch");
		replaceTeamMemberMove(fm, 0, "electabuzz", "ice-punch", "fire-punch");
		expect(fm.members).toEqual([{ name: "electabuzz", moves: ["fire-punch"] }]);
	});

	it("won't add a move already written the way the game prints it", () => {
		const fm: Record<string, unknown> = { members: [{ name: "electabuzz", moves: ["Thunder Punch"] }] };
		expect(() => addTeamMemberMove(fm, 0, "electabuzz", "thunder-punch")).toThrow("already has thunder-punch");
	});
});

describe("an ability on a team whose generation has none", () => {
	it("is kept and warned about on a Gen 1-2 team, and not from Gen 3", () => {
		const fm = { pokedex: "team", generation: 2, members: [{ name: "gengar", ability: "levitate" }, "mew"] };
		const team = read(fm);
		expect(team?.members[0]?.ability).toBe("levitate");
		expect(warnings(team)).toEqual(["gengar's ability levitate is ignored: Gen 2 has no abilities"]);
		expect(warnings(read({ ...fm, generation: 3 }))).toEqual([]);
		expect(warnings(read({ ...fm, generation: undefined }))).toEqual([]);
	});
});

describe("hasAbilities", () => {
	it("is true from Gen 3, and false without a generation", () => {
		expect([null, 2, 3, 9].map(hasAbilities)).toEqual([false, false, true, true]);
	});
});

describe("setTeamMemberItem", () => {
	it("turns a bare name into a map, keeping every other entry and key as written", () => {
		const fm: Record<string, unknown> = { pokedex: "team", tags: ["x"], members: [" Snorlax ", "eevee"] };
		setTeamMemberItem(fm, 0, "snorlax", "leftovers");
		expect(fm).toEqual({ pokedex: "team", tags: ["x"], members: [{ name: " Snorlax ", item: "leftovers" }, "eevee"] });
	});

	it("replaces a map's item, keeping its ability, moves and keys", () => {
		const fm: Record<string, unknown> = {
			members: [{ name: "snorlax", ability: "thick-fat", item: "Chesto Berry", moves: ["rest"], nickname: "Lax" }],
		};
		setTeamMemberItem(fm, 0, "snorlax", "leftovers");
		expect(fm.members).toEqual([{ name: "snorlax", ability: "thick-fat", item: "leftovers", moves: ["rest"], nickname: "Lax" }]);
	});

	it("removing the item writes a bare name once nothing else is set", () => {
		const fm: Record<string, unknown> = { members: [{ name: "snorlax", item: "leftovers" }, { name: "mew", item: "lum-berry", moves: ["surf"] }, "eevee"] };
		setTeamMemberItem(fm, 0, "snorlax", null);
		setTeamMemberItem(fm, 1, "mew", null);
		setTeamMemberItem(fm, 2, "eevee", null);
		expect(fm.members).toEqual(["snorlax", { name: "mew", moves: ["surf"] }, "eevee"]);
	});

	it("refuses when the slot has changed since it was shown", () => {
		const fm: Record<string, unknown> = { members: ["mew"] };
		expect(() => setTeamMemberItem(fm, 0, "eevee", "leftovers")).toThrow("slot 1 has changed since it was shown");
		expect(fm.members).toEqual(["mew"]);
	});

	it("reads back as the item it wrote", () => {
		const fm: Record<string, unknown> = { pokedex: "team", generation: 4, members: ["snorlax"] };
		setTeamMemberItem(fm, 0, "snorlax", "choice-band");
		expect(read(fm)?.members[0]?.item).toBe("choice-band");
	});
});

describe("an item on a team whose generation has none", () => {
	it("is kept and warned about on a Gen 1 team, and not from Gen 2", () => {
		const fm = { pokedex: "team", generation: 1, members: [{ name: "snorlax", item: "Leftovers" }, "mew"] };
		const team = read(fm);
		expect(team?.members[0]?.item).toBe("leftovers");
		expect(warnings(team)).toEqual(["snorlax's item leftovers is ignored: Gen 1 has no held items"]);
		expect(warnings(read({ ...fm, generation: 2 }))).toEqual([]);
		expect(warnings(read({ ...fm, generation: undefined }))).toEqual([]);
	});
});

describe("a name written with punctuation", () => {
	it("reads a move or ability written with an apostrophe, curly or straight, as its PokeAPI name", () => {
		const team = read({
			pokedex: "team",
			generation: 9,
			members: [{ name: "aegislash", moves: ["King’s Shield", "King's Shield ", "Forest's Curse"], ability: "Dragon's Maw", item: "Exp. Share" }],
		});
		expect(team?.members[0]?.moves).toEqual(["kings-shield", "kings-shield", "forests-curse"]);
		expect(team?.members[0]?.ability).toBe("dragons-maw");
		expect(team?.members[0]?.item).toBe("exp-share");
	});

	it("finds a move written with an apostrophe to remove, replace or refuse twice", () => {
		const fm: Record<string, unknown> = { members: [{ name: "aegislash", moves: ["King's Shield", "Shadow Ball"] }] };
		expect(() => addTeamMemberMove(fm, 0, "aegislash", "kings-shield")).toThrow("already has kings-shield");
		replaceTeamMemberMove(fm, 0, "aegislash", "kings-shield", "protect");
		removeTeamMemberMove(fm, 0, "aegislash", "shadow-ball");
		expect(fm.members).toEqual([{ name: "aegislash", moves: ["protect"] }]);
	});

	it("doesn't count a move that is only punctuation toward the four", () => {
		const fm: Record<string, unknown> = { members: [{ name: "aegislash", moves: ["'", "protect", "shadow-ball", "kings-shield"] }] };
		addTeamMemberMove(fm, 0, "aegislash", "sacred-sword");
		expect(fm.members).toEqual([{ name: "aegislash", moves: ["'", "protect", "shadow-ball", "kings-shield", "sacred-sword"] }]);
	});

	it("skips a move that is only punctuation", () => {
		const team = read({ pokedex: "team", generation: 9, members: [{ name: "aegislash", moves: ["'", "protect"] }] });
		expect(team?.members[0]?.moves).toEqual(["protect"]);
		expect(warnings(team)).toEqual(["Entry 1, move 1 skipped: it's empty"]);
	});
});
