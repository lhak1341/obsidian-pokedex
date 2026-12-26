import { describe, expect, it } from "vitest";
import { type TeamEdit, type TeamEditResult, TeamEdits } from "./TeamEdits";
import { TeamRenames } from "./TeamRenames";
import type { TeamSource } from "./VaultTeams";

const PATH = "Teams/Rain.md";
const TEAM = { path: PATH, name: "Rain" };

// Notes in memory behind TeamSource's edit and follow. As in the vault, a change is in
// the note at once, and the edit resolves only once the note is indexed: here,
// when the test says so. A change that throws leaves the note as it was.
class MemoryTeams implements Pick<TeamSource, "edit" | "follow"> {
	readonly notes = new Map<string, Record<string, unknown>>();
	private waiting: (() => void)[] = [];
	private readonly renames = new TeamRenames();

	constructor(members: unknown[]) {
		this.notes.set(PATH, { pokedex: "team", generation: 4, members });
	}

	follow(path: string) {
		return this.renames.follow(path);
	}

	// As the vault does it: the old path is free at once.
	rename(from: string, to: string): void {
		this.notes.set(to, this.notes.get(from) ?? {});
		this.notes.delete(from);
		this.renames.record(from, to);
	}

	create(path: string, members: unknown[]): void {
		this.notes.set(path, { pokedex: "team", generation: 4, members });
		this.renames.arrived(path);
	}

	async edit<T>(path: string, change: (frontmatter: Record<string, unknown>) => T): Promise<T> {
		const note = this.notes.get(path);
		if (!note) throw new Error(`No team note at ${path}`);
		const next = structuredClone(note);
		const result = change(next);
		this.notes.set(path, next);
		await new Promise<void>((resolve) => this.waiting.push(resolve));
		return result;
	}

	async index(): Promise<void> {
		for (const resolve of this.waiting.splice(0)) resolve();
		await new Promise((resolve) => setTimeout(resolve, 0));
	}

	get members(): unknown {
		return this.notes.get(PATH)?.members;
	}
}

const at = (slot: number, name: string) => ({ slot, name, row: null });
const pokemon = (name: string) => ({ name, formLabel: null, pokemonName: name });
const remove = (slot: number, name: string): TeamEdit => ({ kind: "remove", member: at(slot, name) });

function setup(members: unknown[]) {
	const teams = new MemoryTeams(members);
	const edits = new TeamEdits(teams);
	return { teams, edits, run: (edit: TeamEdit) => edits.run(TEAM, edit) };
}

async function undoOf(result: Promise<TeamEditResult>) {
	const settled = await result;
	if (settled.kind !== "done" || !settled.undo) throw new Error(`no undo: ${JSON.stringify(settled)}`);
	return settled.undo;
}

describe("TeamEdits: what waits for the note's re-read", () => {
	const HOLDER = { name: "pikachu", item: "light-ball" };

	it("ignores a second Remove, which would take the next copy", async () => {
		const { teams, run } = setup(["pikachu", HOLDER]);
		void run(remove(0, "pikachu"));
		void run(remove(0, "pikachu"));
		expect(teams.members).toEqual([HOLDER]);
	});

	it("ignores an edit to another slot after a Remove, which would land on another copy", async () => {
		const { teams, run } = setup(["pikachu", HOLDER, "pikachu"]);
		void run(remove(0, "pikachu"));
		void run({ kind: "ability", member: at(1, "pikachu"), ability: "static" });
		expect(teams.members).toEqual([HOLDER, "pikachu"]);
		await teams.index();
		void run({ kind: "ability", member: at(1, "pikachu"), ability: "static" });
		expect(teams.members).toEqual([HOLDER, { name: "pikachu", ability: "static" }]);
	});

	it("ignores a suggestion that takes a member's place after a Remove", async () => {
		const { teams, run } = setup(["pikachu", HOLDER, "pikachu"]);
		void run(remove(0, "pikachu"));
		void run({ kind: "suggestion", row: pokemon("gengar"), replaces: at(1, "pikachu") });
		expect(teams.members).toEqual([HOLDER, "pikachu"]);
	});

	it("still writes what targets no slot after a Remove", async () => {
		const { teams, run } = setup(["pikachu", "gengar"]);
		void run(remove(0, "pikachu"));
		void run({ kind: "add", row: pokemon("snorlax") });
		void run({ kind: "generation", generation: 5 });
		expect(teams.notes.get(PATH)).toEqual({ pokedex: "team", generation: 5, members: ["gengar", "snorlax"] });
	});

	it("still edits another team after a Remove", async () => {
		const { teams, edits, run } = setup(["pikachu"]);
		teams.notes.set("Sun.md", { pokedex: "team", members: ["gengar"] });
		void run(remove(0, "pikachu"));
		void edits.run({ path: "Sun.md", name: "Sun" }, remove(0, "gengar"));
		expect(teams.notes.get("Sun.md")?.members).toEqual([]);
	});

	it("writes two moves picked one after the other", async () => {
		const { teams, run } = setup(["gengar"]);
		void run({ kind: "pick-move", member: at(0, "gengar"), move: "lick", replacing: null });
		void run({ kind: "pick-move", member: at(0, "gengar"), move: "hypnosis", replacing: null });
		expect(teams.members).toEqual([{ name: "gengar", moves: ["lick", "hypnosis"] }]);
	});

	it("ignores a repeat of a pending edit, so a double tap shows no failure", async () => {
		const { teams, run } = setup(["gengar"]);
		const pick: TeamEdit = { kind: "pick-move", member: at(0, "gengar"), move: "lick", replacing: null };
		void run(pick);
		expect(await run({ ...pick })).toEqual({ kind: "ignored" });
		await teams.index();
		expect(await run({ ...pick })).toEqual({ kind: "failed", message: "Couldn't add Lick: gengar already has lick" });
	});

	it("adds the same Pokémon twice from quick-add", async () => {
		const { teams, run } = setup([]);
		void run({ kind: "add", row: pokemon("snorlax") });
		void run({ kind: "add", row: pokemon("snorlax") });
		expect(teams.members).toEqual(["snorlax", "snorlax"]);
	});

	it("applies one suggestion at a time, whichever the second is", async () => {
		const { teams, run } = setup(["gengar"]);
		void run({ kind: "suggestion", row: pokemon("snorlax"), replaces: null });
		void run({ kind: "suggestion", row: pokemon("starmie"), replaces: null });
		expect(teams.members).toEqual(["gengar", "snorlax"]);
		await teams.index();
		void run({ kind: "suggestion", row: pokemon("starmie"), replaces: null });
		expect(teams.members).toEqual(["gengar", "snorlax", "starmie"]);
	});

	it("stops holding edits back once a write has failed", async () => {
		const { teams, run } = setup(["gengar"]);
		expect((await run(remove(0, "pikachu"))).kind).toBe("failed");
		void run(remove(0, "gengar"));
		expect(teams.members).toEqual([]);
	});
});

describe("TeamEdits: Undo", () => {
	it("puts a removed member back as written", async () => {
		const entry = { name: "pikachu", moves: ["Thunder Bolt"] };
		const { teams, run } = setup([entry, "gengar"]);
		const removed = run(remove(0, "pikachu"));
		await teams.index();
		const undo = await undoOf(removed);
		expect(undo.text).toBe("Removed pikachu from Rain. ");
		void undo.run();
		expect(teams.members).toEqual([entry, "gengar"]);
	});

	it("puts a swapped member back, and says so when the newcomer has changed", async () => {
		const { teams, run } = setup([{ name: "gengar", item: "leftovers" }]);
		const swapped = run({ kind: "suggestion", row: pokemon("snorlax"), replaces: at(0, "gengar") });
		await teams.index();
		const undo = await undoOf(swapped);
		expect(undo.text).toBe("Snorlax took gengar's place in Rain. ");
		const set = run({ kind: "item", member: at(0, "snorlax"), item: "leftovers" });
		await teams.index();
		await set;
		expect(await undo.run()).toEqual({ kind: "failed", message: "Couldn't put gengar back: the team has changed since" });
	});

	it("is never held back by another edit", async () => {
		const { teams, run } = setup(["pikachu", "gengar", "snorlax"]);
		const removed = run(remove(0, "pikachu"));
		await teams.index();
		const undo = await undoOf(removed);
		void run(remove(1, "snorlax"));
		void undo.run();
		expect(teams.members).toEqual(["pikachu", "gengar"]);
	});

	it("of a Remove holds back slot edits until the re-read", async () => {
		const { teams, run } = setup(["pikachu", "gengar", "gengar"]);
		const removed = run(remove(0, "pikachu"));
		await teams.index();
		void (await undoOf(removed)).run();
		expect(await run({ kind: "item", member: at(1, "gengar"), item: "leftovers" })).toEqual({ kind: "ignored" });
	});
});

describe("TeamEdits: a note renamed after the edit", () => {
	const HOLDER = { name: "pikachu", item: "light-ball" };

	async function removedThenRenamed() {
		const { teams, edits, run } = setup(["pikachu", HOLDER, "pikachu"]);
		const removed = run(remove(0, "pikachu"));
		await teams.index();
		const undo = await undoOf(removed);
		teams.rename(PATH, "Teams/Storm.md");
		return { teams, edits, undo };
	}

	it("Undo puts the member back, however often the note has moved", async () => {
		const { teams, undo } = await removedThenRenamed();
		teams.rename("Teams/Storm.md", "Old/Storm.md");
		const undone = undo.run();
		await teams.index();
		expect(await undone).toEqual({ kind: "done", undo: null });
		expect(teams.notes.get("Old/Storm.md")?.members).toEqual(["pikachu", HOLDER, "pikachu"]);
	});

	it("Undo leaves a new team at the old path alone", async () => {
		const { teams, undo } = await removedThenRenamed();
		teams.create(PATH, ["gengar"]);
		void undo.run();
		expect(teams.members).toEqual(["gengar"]);
		expect(teams.notes.get("Teams/Storm.md")?.members).toEqual(["pikachu", HOLDER, "pikachu"]);
	});

	it("Undo of a suggested swap follows the note too", async () => {
		const { teams, run } = setup([HOLDER]);
		const swapped = run({ kind: "suggestion", row: pokemon("gengar"), replaces: at(0, "pikachu") });
		await teams.index();
		const undo = await undoOf(swapped);
		teams.rename(PATH, "Teams/Storm.md");
		teams.create(PATH, ["gengar"]);
		void undo.run();
		expect(teams.members).toEqual(["gengar"]);
		expect(teams.notes.get("Teams/Storm.md")?.members).toEqual([HOLDER]);
	});

	it("Undo still holds back slot edits, which now come from the new path", async () => {
		const { teams, edits, undo } = await removedThenRenamed();
		void undo.run();
		const tap = edits.run({ path: "Teams/Storm.md", name: "Storm" }, { kind: "ability", member: at(1, "pikachu"), ability: "static" });
		expect(teams.notes.get("Teams/Storm.md")?.members).toEqual(["pikachu", HOLDER, "pikachu"]);
		expect(await tap).toEqual({ kind: "ignored" });
	});

	it("a Remove holds back slot edits when the note is renamed before the re-read", async () => {
		const { teams, edits, run } = setup(["pikachu", HOLDER, "pikachu"]);
		void run(remove(0, "pikachu"));
		teams.rename(PATH, "Teams/Storm.md");
		void edits.run({ path: "Teams/Storm.md", name: "Storm" }, remove(0, "pikachu"));
		expect(teams.notes.get("Teams/Storm.md")?.members).toEqual([HOLDER, "pikachu"]);
	});
});

describe("TeamEdits: what the screen draws", () => {
	it("holds what is pending until the re-read, and re-reads only at the end", async () => {
		const teams = new MemoryTeams(["gengar"]);
		const updates: [reread: boolean, suggesting: boolean, picked: number][] = [];
		const edits: TeamEdits = new TeamEdits(teams, (reread) => {
			const { suggesting, pickedMoves } = edits.snapshot();
			updates.push([reread, suggesting.has(PATH), pickedMoves.length]);
		});
		void edits.run(TEAM, { kind: "suggestion", row: pokemon("snorlax"), replaces: null });
		await teams.index();
		void edits.run(TEAM, { kind: "pick-move", member: at(0, "gengar"), move: "lick", replacing: null });
		expect(edits.snapshot().pickedMoves).toEqual([{ path: PATH, slot: 0, move: "lick" }]);
		await teams.index();
		expect(updates).toEqual([[false, true, 0], [true, false, 0], [false, false, 1], [true, false, 0]]);
	});

	it("says a Remove and its Undo are moving slots", async () => {
		const { teams, edits, run } = setup(["pikachu", "gengar"]);
		const removed = run(remove(0, "pikachu"));
		expect(edits.snapshot().movingSlots.has(PATH)).toBe(true);
		await teams.index();
		expect(edits.snapshot().movingSlots.has(PATH)).toBe(false);
		void (await undoOf(removed)).run();
		expect(edits.snapshot().movingSlots.has(PATH)).toBe(true);
	});
});

describe("TeamEdits: what a failure says", () => {
	const gone = at(0, "gengar");
	const cases: [TeamEdit, string][] = [
		[{ kind: "generation", generation: 5 }, "set the generation"],
		[{ kind: "game", game: "platinum" }, "set the game"],
		[{ kind: "add", row: pokemon("snorlax") }, "add Snorlax"],
		[remove(0, "gengar"), "remove gengar"],
		[{ kind: "suggestion", row: pokemon("snorlax"), replaces: null }, "add Snorlax"],
		[{ kind: "suggestion", row: pokemon("snorlax"), replaces: gone }, "add Snorlax"],
		[{ kind: "stage", member: gone, to: "haunter", stage: pokemon("haunter") }, "swap in Haunter"],
		[{ kind: "fix-name", member: at(0, "gengr"), to: "gengar" }, "change gengr"],
		[{ kind: "ability", member: gone, ability: "levitate" }, "set Levitate"],
		[{ kind: "ability", member: gone, ability: null }, "remove the ability"],
		[{ kind: "item", member: gone, item: "light-ball" }, "set Light Ball"],
		[{ kind: "item", member: gone, item: "normalium-z--held" }, "set Normalium Z"],
		[{ kind: "item", member: gone, item: null }, "remove the item"],
		[{ kind: "pick-move", member: gone, move: "vice-grip", replacing: null }, "add Vise Grip"],
		[{ kind: "pick-move", member: gone, move: "vice-grip", replacing: "lick" }, "swap in Vise Grip"],
		[{ kind: "fix-move", member: gone, move: "lik", label: "Lik", to: "lick" }, "change Lik"],
		[{ kind: "remove-move", member: gone, move: "lick", label: "Lick" }, "remove Lick"],
	];
	it.each(cases)("%j", async (edit, what) => {
		const edits = new TeamEdits(new MemoryTeams([]));
		expect(await edits.run({ path: "Gone.md", name: "Gone" }, edit)).toEqual({ kind: "failed", message: `Couldn't ${what}: No team note at Gone.md` });
	});
});

describe("TeamEdits: what each edit writes", () => {
	const gengar = { name: "gengar", ability: "levitate", item: "leftovers", moves: ["lick"] };
	const cases: [string, TeamEdit, unknown][] = [
		["a stage keeps the member's set", { kind: "stage", member: at(0, "gengar"), to: "haunter", stage: pokemon("haunter") }, { ...gengar, name: "haunter" }],
		["a fixed name keeps it too", { kind: "fix-name", member: at(0, "gengar"), to: "gastly" }, { ...gengar, name: "gastly" }],
		["a suggested swap leaves it", { kind: "suggestion", row: pokemon("snorlax"), replaces: at(0, "gengar") }, "snorlax"],
		["an ability", { kind: "ability", member: at(0, "gengar"), ability: null }, { name: "gengar", item: "leftovers", moves: ["lick"] }],
		["an item", { kind: "item", member: at(0, "gengar"), item: "light-ball" }, { ...gengar, item: "light-ball" }],
		["a picked move in place of another", { kind: "pick-move", member: at(0, "gengar"), move: "hypnosis", replacing: "lick" }, { ...gengar, moves: ["hypnosis"] }],
		["a fixed move", { kind: "fix-move", member: at(0, "gengar"), move: "lick", label: "Lick", to: "hypnosis" }, { ...gengar, moves: ["hypnosis"] }],
		["a removed move", { kind: "remove-move", member: at(0, "gengar"), move: "lick", label: "Lick" }, { name: "gengar", ability: "levitate", item: "leftovers" }],
	];
	it.each(cases)("%s", (_, edit, expected) => {
		const { teams, run } = setup([gengar]);
		void run(edit);
		expect(teams.members).toEqual([expected]);
	});

	it("the game, and a generation, which drops it", () => {
		const { teams, run } = setup([]);
		void run({ kind: "game", game: "platinum" });
		expect(teams.notes.get(PATH)?.game).toBe("platinum");
		void run({ kind: "generation", generation: 5 });
		expect(teams.notes.get(PATH)).toEqual({ pokedex: "team", generation: 5, members: [] });
	});
});
