import { describe, expect, it } from "vitest";
import liveChains from "../data/__fixtures__/evolution-chains-2026-11.json";
import { makeRegionalFormRow, makeRow } from "../data/__fixtures__/rows";
import {
	canonicalizeEvolutionChain,
	normalizeEvolutionChainForViewed,
	resolveEvolutionVarietyIds,
	type SpeciesVariety,
} from "../data/normalize";
import type { PokedexTableRow, RawEvolutionChain, RawEvolutionChainLink } from "../data/types";
import { evolutionStrip, preEvolutions, shownBranchCount, stageTitle, type StripStage } from "./evolutionStrip";
import { formatPokemonDisplayName } from "./pokemonDisplay";

// The chain a member's strip is drawn from, made the way the repository's
// getScopedEvolutionChain makes it: the live chain, scoped to the member's own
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
) {
	const link = typeof root === "string" ? canonicalizeEvolutionChain(raw[root]).chain : root;
	const speciesName = member.name;
	const chain = await resolveEvolutionVarietyIds(
		normalizeEvolutionChainForViewed(link, { id: member.id, pokemonName: member.pokemonName, speciesName }),
		varietiesOf,
	);
	return evolutionStrip(chain, member.id, new Map(rows.map((row) => [row.id, row])), teamGeneration);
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

	it("shows a stage whose row isn't loaded, without a name to choose (its generation turned off)", async () => {
		const strip = await stripFor("magnemite", row("magneton"), 4, ROWS.filter((r) => r.pokemonName !== "magnezone"));
		const magnezone = strip?.stages[2];
		expect(magnezone?.name).toBe("magnezone");
		// Its sprite is asked for by this id.
		expect(magnezone?.id).toBe(462);
		expect(magnezone?.pokemonName).toBeNull();
		expect(magnezone?.laterGeneration).toBe(false);
	});
});

describe("stageTitle", () => {
	const titles = async (teamGeneration: number | null, rows?: readonly PokedexTableRow[]) =>
		(await stripFor("magnemite", row("magneton"), teamGeneration, rows))?.stages.map((s) => stageTitle(s, teamGeneration));

	it("names a stage, and says when the team's generation doesn't have it", async () => {
		expect(await titles(1)).toEqual(["Magnemite", "Magneton", "Magnezone · not in Gen 1"]);
		expect(await titles(null)).toEqual(["Magnemite", "Magneton", "Magnezone"]);
	});

	it("says when no row is loaded for it", async () => {
		const loaded = ROWS.filter((r) => r.pokemonName !== "magnemite");
		expect(await titles(4, loaded)).toEqual(["Magnemite · not loaded", "Magneton", "Magnezone"]);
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
