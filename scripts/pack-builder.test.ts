import { describe, expect, it } from "vitest";
import bulbasaurSpecies from "../src/data/__fixtures__/bulbasaur-species.json";
import liveChains from "../src/data/__fixtures__/evolution-chains-2026-11.json";
import { bulbasaur } from "../src/data/__fixtures__/fakes";
import { buildPack, formatSummary, parsePart, serializePart, type BuildResult } from "./pack-builder";

const resource = (name: string, url = "") => ({ name, url });

const encounter = (area: string, version: string, method: string, conditions: string[] = []) => ({
	location_area: resource(area),
	version_details: [
		{
			version: resource(version),
			encounter_details: [{ method: resource(method), condition_values: conditions.map((name) => resource(name)) }],
		},
	],
});

// PokeAPI records by path, as api-data lays them out: Farfetch'd, its Galarian
// form and Sirfetch'd, whose one evolution only the Galarian form can take.
function records(): Record<string, unknown> {
	const pokemon = (id: number, name: string) => ({ ...bulbasaur, id, name });
	const species = (id: number, name: string, varieties: [string, number][]) => ({
		...bulbasaurSpecies,
		id,
		name,
		evolution_chain: { url: "/api/v2/evolution-chain/35/" },
		varieties: varieties.map(([variety, varietyId], i) => ({
			is_default: i === 0,
			pokemon: resource(variety, `/api/v2/pokemon/${varietyId}/`),
		})),
	});
	return {
		"pokemon-species": {
			results: [resource("farfetchd", "/api/v2/pokemon-species/83/"), resource("sirfetchd", "/api/v2/pokemon-species/865/")],
		},
		"pokemon-species/83": species(83, "farfetchd", [["farfetchd", 83], ["farfetchd-galar", 10166]]),
		"pokemon-species/865": species(865, "sirfetchd", [["sirfetchd", 865]]),
		"pokemon/83": pokemon(83, "farfetchd"),
		"pokemon/865": pokemon(865, "sirfetchd"),
		"pokemon/10166": pokemon(10166, "farfetchd-galar"),
		"pokemon/83/encounters": [
			encounter("vermilion-city-area", "firered", "npc-trade", ["trade-spearow"]),
			encounter("kanto-route-13-area", "firered", "walk"),
			encounter("kanto-route-12-area", "firered", "walk"),
			encounter("johto-route-38-area", "heartgold", "gift"),
			encounter("nowhere-area", "heartgold", "walk"),
			encounter("vermilion-city-area", "red", "npc-trade", ["trade-spearow"]),
		],
		"pokemon/865/encounters": [],
		"evolution-chain/35": liveChains.farfetchd,
		location: { results: [resource("vermilion", "/api/v2/location/1/"), resource("route-38", "/api/v2/location/2/")] },
		"location/1": {
			region: resource("kanto"),
			areas: ["vermilion-city-area", "kanto-route-12-area", "kanto-route-13-area"].map((name) => resource(name)),
		},
		"location/2": { region: resource("johto"), areas: [resource("johto-route-38-area")] },
	};
}

const build = (
	files: Record<string, unknown>,
	current: Parameters<typeof buildPack>[1] = null,
	allowRemovals = false,
): BuildResult => buildPack((path) => files[path], current, { allowRemovals });

function built(result: BuildResult) {
	if (!result.ok) throw new Error(`refused: ${JSON.stringify(result)}`);
	return result;
}

describe("buildPack", () => {
	it("gives every species and regional form a row, in the table's order, without its capture places", () => {
		const { rows } = built(build(records())).parts;
		expect(rows.map((r) => [r.pokemonName, r.id, r.dexNumber, r.generationId])).toEqual([
			["farfetchd", 83, 83, 1],
			["farfetchd-galar", 10166, 83, 8],
			["sirfetchd", 865, 865, 8],
		]);
		expect(rows.filter((r) => "encounterLocationsAllGens" in r)).toEqual([]);
	});

	it("reads each row's evolution stage from its own form's chain", () => {
		const { rows } = built(build(records())).parts;
		expect(rows.map((r) => [r.pokemonName, r.evolutionStages, r.isFinalStage])).toEqual([
			["farfetchd", 0, true],
			["farfetchd-galar", 1, false],
			["sirfetchd", 1, true],
		]);
	});

	it("groups capture places by generation and region, with how a place hands the Pokémon over", () => {
		// Red is a game the app shows no places for.
		expect(built(build(records())).parts.encounters).toEqual([
			["farfetchd", 3, "kanto", ["kanto-route-12-area", "kanto-route-13-area", ["vermilion-city-area", "trade", "spearow"]]],
			["farfetchd", 4, "johto", [["johto-route-38-area", "gift"]]],
			["farfetchd", 4, null, ["nowhere-area"]],
		]);
	});

	it.each(["pokemon-species", "pokemon-species/83", "pokemon/865", "pokemon/10166", "pokemon/83/encounters", "evolution-chain/35", "location", "location/2"])(
		"refuses when %s is missing, removals allowed or not",
		(path) => {
			const files = records();
			delete files[path];
			for (const allowRemovals of [false, true]) {
				expect(build(files, null, allowRemovals)).toEqual({ ok: false, missing: [path], disappeared: [] });
			}
		},
	);

	it.each(["pokemon-species", "location"])("never reads a %s list without results as an empty one", (path) => {
		expect(() => build({ ...records(), [path]: {} })).toThrow();
	});

	it("names every missing file at once, so one download fetches them all", () => {
		const files = records();
		delete files["pokemon/83"];
		delete files["location/1"];
		const result = build(files);
		expect(result.ok ? [] : [...result.missing].sort()).toEqual(["location/1", "pokemon/83"]);
	});

	it("refuses when a Pokémon of the current pack has disappeared, unless removals are allowed", () => {
		const current = built(build(records())).parts;
		const files = records();
		files["pokemon-species/83"] = { ...(files["pokemon-species/83"] as object), varieties: [] };
		expect(build(files, current)).toEqual({ ok: false, missing: [], disappeared: ["farfetchd-galar"] });
		const allowed = built(build(files, current, true));
		expect(allowed.parts.rows.map((r) => r.pokemonName)).toEqual(["farfetchd", "sirfetchd"]);
		expect(allowed.summary[0].removed).toEqual(["farfetchd-galar"]);
	});

	it("sums up what was added, removed and changed in each part", () => {
		const current = built(build(records())).parts;
		const files = records();
		files["pokemon-species/865"] = { ...(files["pokemon-species/865"] as object), capture_rate: 90 };
		files["pokemon/865/encounters"] = [encounter("vermilion-city-area", "x", "walk")];
		files["pokemon/83/encounters"] = [
			encounter("kanto-route-12-area", "firered", "walk"),
			encounter("kanto-route-13-area", "firered", "gift"),
		];
		expect(built(build(files, current)).summary).toEqual([
			{ part: "rows", total: 3, added: [], removed: [], changed: ["sirfetchd: catchRate 45 -> 90"] },
			{
				part: "encounters",
				total: 2,
				added: ["sirfetchd, Gen 6, kanto"],
				removed: ["farfetchd, Gen 4, johto", "farfetchd, Gen 4, no region"],
				changed: [
					'farfetchd, Gen 3, kanto: +["kanto-route-13-area","gift"] -"kanto-route-13-area" -["vermilion-city-area","trade","spearow"]',
				],
			},
		]);
	});

	it("reports nothing when nothing changed, and all of it as added with no current pack", () => {
		const first = built(build(records()));
		expect(first.summary.map((s) => [s.added.length, s.removed.length, s.changed.length])).toEqual([[3, 0, 0], [3, 0, 0]]);
		const again = built(build(records(), first.parts));
		expect(again.summary.map((s) => [s.added.length, s.removed.length, s.changed.length])).toEqual([[0, 0, 0], [0, 0, 0]]);
	});
});

describe("formatSummary", () => {
	it("counts each kind and shows a few examples of it", () => {
		const added = ["a", "b", "c", "d", "e", "f", "g"];
		expect(formatSummary([{ part: "rows", total: 9, added, removed: [], changed: ["h: height 1 -> 2"] }])).toEqual([
			"rows: 9 records, 7 added, 0 removed, 1 changed",
			"  added: a",
			"  added: b",
			"  added: c",
			"  added: d",
			"  added: e",
			"  ... and 2 more",
			"  changed: h: height 1 -> 2",
		]);
	});
});

describe("a part's file", () => {
	it("holds one JSON record per line and reads back the same", () => {
		const { encounters } = built(build(records())).parts;
		const text = serializePart(encounters);
		expect(text.split("\n").length).toBe(encounters.length + 1);
		expect(text.endsWith("]\n")).toBe(true);
		expect(parsePart(text)).toEqual(encounters);
	});
});
