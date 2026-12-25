import { describe, expect, it } from "vitest";
import liveChains from "../../scripts/__fixtures__/evolution-chains-2026-11.json";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import {
	canonicalizeEvolutionChain,
	normalizeEvolutionChainForViewed,
	resolveEvolutionVarietyIds,
	type SpeciesVariety,
} from "../../scripts/normalize";
import type { RawEvolutionChain, RawEvolutionChainLink } from "../../scripts/pokeapi-types";
import type { PokedexTableRow } from "../data/types";
import { FakePokeApiClient, MemoryCacheStore } from "../data/__fixtures__/fakes";
import { bundledPack } from "../data/bundledPack";
import { PokedexRepository } from "../data/PokedexRepository";
import { evolutionStrip, preEvolutions, shownBranchCount, stageTitle, stripNote, type StripStage } from "./evolutionStrip";
import { formatPokemonDisplayName } from "./pokemonDisplay";

// The chain a member's strip is drawn from, made the way the Data pack's
// builder makes it: the live chain, scoped to the member's own
// variety, with variety ids resolved from its species' varieties.
const raw = liveChains as unknown as Record<string, RawEvolutionChain>;
const varieties: Record<number, [string, number][]> = {
	26: [["raichu", 26], ["raichu-alola", 10100]],
	52: [["meowth", 52], ["meowth-alola", 10107], ["meowth-galar", 10161]],
	53: [["persian", 53], ["persian-alola", 10108]],
};
const varietiesOf = (dexNumber: number) =>
	Promise.resolve((varieties[dexNumber] ?? []).map(([name, id]): SpeciesVariety => ({ name, id })));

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

async function stripFor(
	root: RawEvolutionChainLink | string,
	member: PokedexTableRow,
	teamGeneration: number | null,
	rows: readonly PokedexTableRow[] = ROWS,
	enabled: readonly number[] = [],
) {
	const link = typeof root === "string" ? canonicalizeEvolutionChain(raw[root]).chain : root;
	const speciesName = member.name;
	const chain = await resolveEvolutionVarietyIds(
		normalizeEvolutionChainForViewed(link, { id: member.id, pokemonName: member.pokemonName, speciesName }),
		varietiesOf,
	);
	return evolutionStrip(chain, member.id, new Map(rows.map((row) => [row.id, row])), enabled, teamGeneration);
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
	it("shows a linear line whole, the member ringed and a later-generation stage marked", async () => {
		const strip = await stripFor("magnemite", row("magneton"), 1);
		expect(show(strip?.stages ?? [])).toEqual(["magnemite", "magneton*", "magnezone (later)"]);
		expect(strip?.branches).toEqual([]);
	});

	it("gives each stage the name a slot is rewritten to", async () => {
		const strip = await stripFor("magnemite", row("magneton"), 4);
		expect(strip?.stages.map((s) => s.pokemonName)).toEqual(["magnemite", "magneton", "magnezone"]);
		expect(strip?.stages.some((s) => s.laterGeneration)).toBe(false);
	});

	it("shows a branching line's member with no pre-evolution alone, its branches behind +N", async () => {
		const strip = await stripFor("eevee", row("eevee"), 9);
		expect(show(strip?.stages ?? [])).toEqual(["eevee*"]);
		expect(show(strip?.branches ?? [])).toEqual([
			"vaporeon", "jolteon", "flareon", "espeon", "umbreon", "leafeon", "glaceon", "sylveon",
		]);
	});

	it("shows a branch member with its pre-evolutions, the other branches behind +N", async () => {
		const strip = await stripFor("eevee", row("umbreon"), 2);
		expect(show(strip?.stages ?? [])).toEqual(["eevee", "umbreon*"]);
		expect(show(strip?.branches ?? [])).toEqual([
			"vaporeon", "jolteon", "flareon", "espeon", "leafeon (later)", "glaceon (later)", "sylveon (later)",
		]);
	});

	it("keeps a single path past the member in the strip, branching only where the line does (Pichu)", async () => {
		const strip = await stripFor("pichu", row("pichu"), 9);
		expect(show(strip?.stages ?? [])).toEqual(["pichu*", "pikachu"]);
		expect(show(strip?.branches ?? [])).toEqual(["raichu", "Alolan raichu"]);
		expect(strip?.branches.map((s) => s.pokemonName)).toEqual(["raichu", "raichu-alola"]);
	});

	it("follows a regional form's own line (Alolan Meowth to Alolan Persian)", async () => {
		const strip = await stripFor("meowth", row("meowth-alola"), 7);
		expect(show(strip?.stages ?? [])).toEqual(["Alolan meowth*", "Alolan persian"]);
		expect(strip?.stages.map((s) => s.pokemonName)).toEqual(["meowth-alola", "persian-alola"]);
		expect(strip?.branches).toEqual([]);
	});

	it("has no strip for a member with no line", async () => {
		const rotom: RawEvolutionChainLink = {
			species: { name: "rotom", url: "https://pokeapi.co/api/v2/pokemon-species/479/" },
			evolution_details: [],
			evolves_to: [],
		};
		const wash = makeRegionalFormRow(species("rotom", 479), { id: 10009, generationId: 4, formLabel: "wash", name: "rotom", pokemonName: "rotom-wash" });
		expect(await stripFor(rotom, wash, 4, [wash])).toBeNull();
		expect(await stripFor(rotom, species("rotom", 479), 4, [species("rotom", 479)])).toBeNull();
	});

	it("draws a stage whose generation is off, and says which it is", async () => {
		// Magnezone is Gen 4's, on a Gen 1 team: off, which is why it can't be
		// chosen, whatever the team's generation has.
		const strip = await stripFor("magnemite", row("magneton"), 1, ROWS, [1, 2, 3]);
		expect(show(strip?.stages ?? [])).toEqual(["magnemite", "magneton*", "magnezone"]);
		expect(strip?.stages.map((s) => s.offGeneration)).toEqual([null, null, 4]);
		// Its sprite is asked for by this id.
		expect(strip?.stages[2]?.id).toBe(462);
	});
});

// Over the committed pack, whose chains hold forms with no row of their own.
describe("evolutionStrip, from the pack", () => {
	const repository = new PokedexRepository(new FakePokeApiClient(), new MemoryCacheStore(), bundledPack);
	const allRows = new Map(repository.getTableRows().map((r) => [r.id, r]));
	const stripOf = (id: number) => {
		const chain = repository.getEvolutionChain(id);
		if (!chain) throw new Error(`no chain for ${id}`);
		return evolutionStrip(chain, id, allRows, [], 9);
	};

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
	const titles = async (teamGeneration: number | null, enabled?: readonly number[]) =>
		(await stripFor("magnemite", row("magneton"), teamGeneration, ROWS, enabled))?.stages.map((s) => stageTitle(s, teamGeneration));

	it("names a stage, and says when the team's generation doesn't have it", async () => {
		expect(await titles(1)).toEqual(["Magnemite", "Magneton", "Magnezone · not in Gen 1"]);
		expect(await titles(null)).toEqual(["Magnemite", "Magneton", "Magnezone"]);
	});

	it("says a stage's generation is off, rather than that the team's doesn't have it", async () => {
		expect(await titles(1, [1])).toEqual(["Magnemite", "Magneton", "Magnezone · Gen 4 is off"]);
	});
});

describe("stripNote", () => {
	const noteFor = async (root: string, member: string, teamGeneration: number | null, enabled: readonly number[], options: { drawn?: number; markLater?: boolean } = {}) => {
		const strip = await stripFor(root, row(member), teamGeneration, ROWS, enabled);
		if (!strip) throw new Error("no strip");
		return stripNote([...strip.stages, ...strip.branches.slice(0, options.drawn ?? 0)], teamGeneration, options.markLater ?? true);
	};

	it("says why a stage is dashed, and why one can't be chosen", async () => {
		expect(await noteFor("magnemite", "magneton", 4, [])).toBeNull();
		expect(await noteFor("magnemite", "magneton", 1, [])).toBe("Dashed: not in Gen 1");
		expect(await noteFor("magnemite", "magneton", 4, [1])).toBe("Can't be chosen: Gen 4 is off");
	});

	it("says both, and leaves the first out where the member's own card says it", async () => {
		// Pichu is Gen 2's and on, Alolan Raichu Gen 7's and off.
		expect(await noteFor("pichu", "raichu-alola", 1, [1, 2])).toBe("Dashed: not in Gen 1 · Can't be chosen: Gen 7 is off");
		expect(await noteFor("pichu", "raichu-alola", 1, [1, 2], { markLater: false })).toBe("Can't be chosen: Gen 7 is off");
	});

	it("explains a dashed branch beside the line as it does a dashed stage in it", async () => {
		// Umbreon's fifth branch is Leafeon, Gen 4's.
		expect(await noteFor("eevee", "umbreon", 2, [], { drawn: 4 })).toBeNull();
		expect(await noteFor("eevee", "umbreon", 2, [], { drawn: 5 })).toBe("Dashed: not in Gen 2");
	});

	it("names each generation that is off once, among the stages drawn", async () => {
		// Eevee's branches: three of Gen 1, two each of Gens 2 and 4, one of Gen 6.
		expect(await noteFor("eevee", "eevee", 1, [1])).toBeNull();
		expect(await noteFor("eevee", "eevee", 1, [1], { drawn: 4 })).toBe("Can't be chosen: Gen 2 is off");
		expect(await noteFor("eevee", "eevee", 1, [1], { drawn: 8 })).toBe("Can't be chosen: Gens 2, 4 and 6 are off");
	});
});

describe("preEvolutions", () => {
	const ids = async (root: string, member: PokedexTableRow) => {
		const link = canonicalizeEvolutionChain(raw[root]).chain;
		const chain = await resolveEvolutionVarietyIds(
			normalizeEvolutionChainForViewed(link, { id: member.id, pokemonName: member.pokemonName, speciesName: member.name }),
			varietiesOf,
		);
		return preEvolutions(chain, member.id)?.map((stage) => stage.name) ?? null;
	};

	it("lists the stages before the member, first stage first", async () => {
		expect(await ids("magnemite", row("magnezone"))).toEqual(["magnemite", "magneton"]);
		expect(await ids("eevee", row("jolteon"))).toEqual(["eevee"]);
	});

	it("is empty for a first stage, and null for a member the chain doesn't hold", async () => {
		expect(await ids("magnemite", row("magnemite"))).toEqual([]);
		expect(await ids("magnemite", row("eevee"))).toBeNull();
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
