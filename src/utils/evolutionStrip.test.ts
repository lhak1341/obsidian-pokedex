import { describe, expect, it } from "vitest";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import type { PokedexTableRow } from "../data/types";
import { FakePokeApiClient, MemoryCacheStore } from "../data/__fixtures__/fakes";
import { bundledPack } from "../data/bundledPack";
import { PokedexRepository } from "../data/PokedexRepository";
import { evolutionStrip, preEvolutions, shownBranchCount, stageTitle, stripNote, type StripStage } from "./evolutionStrip";
import { formatPokemonDisplayName } from "./pokemonDisplay";

// Each chain as the plugin reads it, from the committed pack, so no test here
// knows how the builder makes one.
const repository = new PokedexRepository(new FakePokeApiClient(), new MemoryCacheStore(), bundledPack);
const chainOf = (id: number) => {
	const chain = repository.getEvolutionChain(id);
	if (!chain) throw new Error(`no chain for ${id}`);
	return chain;
};

const species = (name: string, dexNumber: number, generationId?: number) =>
	makeRow({ id: dexNumber, dexNumber, name, pokemonName: name, ...(generationId !== undefined && { generationId }) });
const ROWS: PokedexTableRow[] = [
	species("pichu", 172),
	species("pikachu", 25),
	species("raichu", 26),
	makeRegionalFormRow(species("raichu", 26), { id: 10100, generationId: 7, formLabel: "Alolan", name: "raichu", pokemonName: "raichu-alola" }),
	species("magnemite", 81),
	species("magneton", 82),
	species("magnezone", 462),
	...["eevee", "vaporeon", "jolteon", "flareon"].map((name, i) => species(name, 133 + i)),
	species("espeon", 196),
	species("umbreon", 197),
	species("leafeon", 470),
	species("glaceon", 471),
	species("sylveon", 700),
	species("meowth", 52),
	species("persian", 53),
	makeRegionalFormRow(species("meowth", 52), { id: 10107, generationId: 7, formLabel: "Alolan", name: "meowth", pokemonName: "meowth-alola" }),
	makeRegionalFormRow(species("persian", 53), { id: 10108, generationId: 7, formLabel: "Alolan", name: "persian", pokemonName: "persian-alola" }),
];

function stripFor(
	member: PokedexTableRow,
	teamGeneration: number | null,
	rows: readonly PokedexTableRow[] = ROWS,
	enabled: readonly number[] = [],
) {
	return evolutionStrip(chainOf(member.id), member.id, new Map(rows.map((row) => [row.id, row])), enabled, teamGeneration);
}

const row = (pokemonName: string) => {
	const found = ROWS.find((r) => r.pokemonName === pokemonName);
	if (!found) throw new Error(`no row ${pokemonName}`);
	return found;
};
// What a stage reads as on the card: its name (the ringed one starred), and
// the mark of a stage later than the team's generation.
const show = (stages: readonly StripStage[]) =>
	stages.map((s) => `${formatPokemonDisplayName(s)}${s.current ? "*" : ""}${s.laterGeneration ? " (later)" : ""}`);

describe("evolutionStrip", () => {
	it("shows a linear line whole, the member ringed and a later-generation stage marked", () => {
		const strip = stripFor(row("magneton"), 1);
		expect(show(strip?.stages ?? [])).toEqual(["magnemite", "magneton*", "magnezone (later)"]);
		expect(strip?.branches).toEqual([]);
	});

	it("gives each stage the name a slot is rewritten to", () => {
		const strip = stripFor(row("magneton"), 4);
		expect(strip?.stages.map((s) => s.pokemonName)).toEqual(["magnemite", "magneton", "magnezone"]);
		expect(strip?.stages.some((s) => s.laterGeneration)).toBe(false);
	});

	it("shows a branching line's member with no pre-evolution alone, its branches behind +N", () => {
		const strip = stripFor(row("eevee"), 9);
		expect(show(strip?.stages ?? [])).toEqual(["eevee*"]);
		expect(show(strip?.branches ?? [])).toEqual([
			"vaporeon", "jolteon", "flareon", "espeon", "umbreon", "leafeon", "glaceon", "sylveon",
		]);
	});

	it("shows a branch member with its pre-evolutions, the other branches behind +N", () => {
		const strip = stripFor(row("umbreon"), 2);
		expect(show(strip?.stages ?? [])).toEqual(["eevee", "umbreon*"]);
		expect(show(strip?.branches ?? [])).toEqual([
			"vaporeon", "jolteon", "flareon", "espeon", "leafeon (later)", "glaceon (later)", "sylveon (later)",
		]);
	});

	it("keeps a single path past the member in the strip, branching only where the line does (Pichu)", () => {
		const strip = stripFor(row("pichu"), 9);
		expect(show(strip?.stages ?? [])).toEqual(["pichu*", "pikachu"]);
		expect(show(strip?.branches ?? [])).toEqual(["raichu", "Alolan raichu"]);
		expect(strip?.branches.map((s) => s.pokemonName)).toEqual(["raichu", "raichu-alola"]);
	});

	it("follows a regional form's own line (Alolan Meowth to Alolan Persian)", () => {
		const strip = stripFor(row("meowth-alola"), 7);
		expect(show(strip?.stages ?? [])).toEqual(["Alolan meowth*", "Alolan persian"]);
		expect(strip?.stages.map((s) => s.pokemonName)).toEqual(["meowth-alola", "persian-alola"]);
		expect(strip?.branches).toEqual([]);
	});

	it("has no strip for a member with no line", () => {
		const wash = makeRegionalFormRow(species("rotom", 479), { id: 10009, generationId: 4, formLabel: "wash", name: "rotom", pokemonName: "rotom-wash" });
		expect(stripFor(wash, 4, [wash])).toBeNull();
		expect(stripFor(species("rotom", 479), 4, [species("rotom", 479)])).toBeNull();
	});

	it("draws a stage whose generation is off, and says which it is", () => {
		// Magnezone is Gen 4's, on a Gen 1 team: off, which is why it can't be
		// chosen, whatever the team's generation has.
		const strip = stripFor(row("magneton"), 1, ROWS, [1, 2, 3]);
		expect(show(strip?.stages ?? [])).toEqual(["magnemite", "magneton*", "magnezone"]);
		expect(strip?.stages.map((s) => s.offGeneration)).toEqual([null, null, 4]);
		// Its sprite is asked for by this id.
		expect(strip?.stages[2]?.id).toBe(462);
	});
});

// Over the committed pack, whose chains hold forms with no row of their own.
describe("evolutionStrip, from the pack", () => {
	const allRows = new Map(repository.getTableRows().map((r) => [r.id, r]));
	const stripOf = (id: number) => evolutionStrip(chainOf(id), id, allRows, [], 9);

	it("offers every form of a stage that has a row, under its row's name (Lycanroc)", () => {
		expect(stripOf(744)?.stages.map((s) => s.pokemonName)).toEqual(["rockruff"]);
		expect(show(stripOf(744)?.branches ?? [])).toEqual(["Midday lycanroc", "Midnight lycanroc", "Dusk lycanroc"]);
		expect(show(stripOf(10126)?.stages ?? [])).toEqual(["rockruff", "Midnight lycanroc*"]);
	});

	it("follows a form's own line, the default form's too, and has none for one that nothing evolves into", () => {
		expect(show(stripOf(10027)?.stages ?? [])).toEqual(["Small pumpkaboo*", "Small gourgeist"]);
		expect(show(stripOf(711)?.stages ?? [])).toEqual(["Average pumpkaboo", "Average gourgeist*"]);
		expect([stripOf(710)?.branches, stripOf(711)?.branches]).toEqual([[], []]);
		expect([10272, 10009].map(stripOf)).toEqual([null, null]);
	});

	it("leaves out a stage that can't be a member, so its line has no branch (three-segment Dudunsparce)", () => {
		expect(repository.getEvolutionChain(206)?.children.map((c) => c.id)).toEqual([982, 10255]);
		expect(stripOf(206)?.stages.map((s) => s.pokemonName)).toEqual(["dunsparce", "dudunsparce-two-segment"]);
		expect(stripOf(206)?.branches).toEqual([]);
	});

	it("draws every row of every line it draws, as a stage or a branch", () => {
		// Leaving out a form must never drop a row past it.
		const missing = [...allRows.values()].flatMap((r) => {
			const strip = stripOf(r.id);
			if (!strip) return [];
			const drawn = new Set([...strip.stages, ...strip.branches].map((s) => s.id));
			const ids = (node: NonNullable<ReturnType<typeof repository.getEvolutionChain>>): number[] => [node.id, ...node.children.flatMap(ids)];
			const chain = repository.getEvolutionChain(r.id);
			return chain ? ids(chain).filter((id) => allRows.has(id) && !drawn.has(id)) : [];
		});
		expect(missing).toEqual([]);
	});
});

describe("stageTitle", () => {
	const titles = (teamGeneration: number | null, enabled?: readonly number[]) =>
		stripFor(row("magneton"), teamGeneration, ROWS, enabled)?.stages.map((s) => stageTitle(s, teamGeneration));

	it("names a stage, and says when the team's generation doesn't have it", () => {
		expect(titles(1)).toEqual(["Magnemite", "Magneton", "Magnezone · not in Gen 1"]);
		expect(titles(null)).toEqual(["Magnemite", "Magneton", "Magnezone"]);
	});

	it("says a stage's generation is off, rather than that the team's doesn't have it", () => {
		expect(titles(1, [1])).toEqual(["Magnemite", "Magneton", "Magnezone · Gen 4 is off"]);
	});
});

describe("stripNote", () => {
	const noteFor = (member: string, teamGeneration: number | null, enabled: readonly number[], options: { drawn?: number; markLater?: boolean } = {}) => {
		const strip = stripFor(row(member), teamGeneration, ROWS, enabled);
		if (!strip) throw new Error("no strip");
		return stripNote([...strip.stages, ...strip.branches.slice(0, options.drawn ?? 0)], teamGeneration, options.markLater ?? true);
	};

	it("says why a stage is dashed, and why one can't be chosen", () => {
		expect(noteFor("magneton", 4, [])).toBeNull();
		expect(noteFor("magneton", 1, [])).toBe("Dashed: not in Gen 1");
		expect(noteFor("magneton", 4, [1])).toBe("Can't be chosen: Gen 4 is off");
	});

	it("says both, and leaves the first out where the member's own card says it", () => {
		// Pichu is Gen 2's and on, Alolan Raichu Gen 7's and off.
		expect(noteFor("raichu-alola", 1, [1, 2])).toBe("Dashed: not in Gen 1 · Can't be chosen: Gen 7 is off");
		expect(noteFor("raichu-alola", 1, [1, 2], { markLater: false })).toBe("Can't be chosen: Gen 7 is off");
	});

	it("explains a dashed branch beside the line as it does a dashed stage in it", () => {
		// Umbreon's fifth branch is Leafeon, Gen 4's.
		expect(noteFor("umbreon", 2, [], { drawn: 4 })).toBeNull();
		expect(noteFor("umbreon", 2, [], { drawn: 5 })).toBe("Dashed: not in Gen 2");
	});

	it("names each generation that is off once, among the stages drawn", () => {
		// Eevee's branches: three of Gen 1, two each of Gens 2 and 4, one of Gen 6.
		expect(noteFor("eevee", 1, [1])).toBeNull();
		expect(noteFor("eevee", 1, [1], { drawn: 4 })).toBe("Can't be chosen: Gen 2 is off");
		expect(noteFor("eevee", 1, [1], { drawn: 8 })).toBe("Can't be chosen: Gens 2, 4 and 6 are off");
	});
});

describe("preEvolutions", () => {
	const ids = (chainId: number, member: PokedexTableRow) =>
		preEvolutions(chainOf(chainId), member.id)?.map((stage) => stage.name) ?? null;

	it("lists the stages before the member, first stage first", () => {
		expect(ids(81, row("magnezone"))).toEqual(["magnemite", "magneton"]);
		expect(ids(133, row("jolteon"))).toEqual(["eevee"]);
	});

	it("is empty for a first stage, and null for a member the chain doesn't hold", () => {
		expect(ids(81, row("magnemite"))).toEqual([]);
		expect(ids(81, row("eevee"))).toBeNull();
	});
});

describe("shownBranchCount", () => {
	// 29px a stage, 28px for "+N": Jolteon's strip (Eevee, Jolteon, 7 branches).
	it("shows every branch when the whole line fits", () => {
		expect(shownBranchCount(9 * 29, 29, 28, 2, 7)).toBe(7);
	});

	it("shows what fits beside +N, which holds at least one", () => {
		// 203px: 2 stages (58) and +N (28) leave 117, four stages.
		expect(shownBranchCount(203, 29, 28, 2, 7)).toBe(4);
		// One short of the whole line: the last stage goes behind "+1".
		expect(shownBranchCount(9 * 29 - 1, 29, 28, 2, 7)).toBe(6);
	});

	it("keeps every branch behind +N when none fits, and has nothing to fit with no branch", () => {
		expect(shownBranchCount(80, 29, 28, 2, 7)).toBe(0);
		expect(shownBranchCount(20, 29, 28, 2, 0)).toBe(0);
	});
});
