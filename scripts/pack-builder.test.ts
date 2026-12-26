import { describe, expect, it } from "vitest";
import { TYPE_NAMES } from "../src/data/constants";
import bulbasaurSpecies from "./__fixtures__/bulbasaur-species.json";
import liveChains from "./__fixtures__/evolution-chains-2026-11.json";
import { buildPack, type BuildResult, parsePart, serializePart } from "./pack-builder";
import { type CurrentPack, formatSummary } from "./pack-summary";
import { bulbasaur } from "./pokeapi-fixtures";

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

const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";

const sprites = (id: number) => ({
	front_default: `${SPRITES}/pokemon/${id}.png`,
	front_shiny: `${SPRITES}/pokemon/shiny/${id}.png`,
	other: {
		"official-artwork": {
			front_default: `${SPRITES}/pokemon/other/official-artwork/${id}.png`,
			front_shiny: `${SPRITES}/pokemon/other/official-artwork/shiny/${id}.png`,
		},
		home: {
			front_default: `${SPRITES}/pokemon/other/home/${id}.png`,
			front_shiny: `${SPRITES}/pokemon/other/home/shiny/${id}.png`,
		},
	},
});

const english = (name: string) => [{ name: `(fr) ${name}`, language: resource("fr") }, { name, language: resource("en") }];
const effects = (text: string | null) => (text === null ? [] : [{ effect: "long", short_effect: text, language: resource("en") }]);

const move = (name: string, label: string, over: object = {}) => ({
	name,
	names: english(label),
	type: resource("normal"),
	damage_class: resource("physical"),
	power: 40,
	accuracy: 100,
	pp: 35,
	past_values: [],
	flavor_text_entries: [{ flavor_text: "Hits\nhard.", language: resource("en"), version_group: resource("emerald") }],
	...over,
});

const ability = (name: string, label: string, effect: string | null, mainSeries = true) => ({
	name,
	names: english(label),
	effect_entries: effects(effect),
	is_main_series: mainSeries,
});

const item = (name: string, label: string, effect: string | null, over: object = {}) => ({
	name,
	names: english(label),
	category: resource("held-items"),
	effect_entries: effects(effect),
	flavor_text_entries: [
		{ text: "An older text.", language: resource("en"), version_group: resource("sword-shield") },
		{ text: "The newest\ntext.", language: resource("en"), version_group: resource("scarlet-violet") },
	],
	game_indices: [{ generation: resource("generation-iv") }, { generation: resource("generation-iii") }],
	sprites: { default: `${SPRITES}/items/${name}.png` },
	...over,
});

// The records of one kind, with the list that names them.
function kind(path: string, entries: [id: number, record: { name: string }][]): Record<string, unknown> {
	return {
		[path]: { results: entries.map(([id, { name }]) => resource(name, `/api/v2/${path}/${id}/`)) },
		...Object.fromEntries(entries.map(([id, record]) => [`${path}/${id}`, record])),
	};
}

const HELD_CATEGORIES = [
	"held-items", "bad-held-items", "choice", "plates", "species-specific", "type-enhancement", "jewels", "mega-stones", "memories",
	"z-crystals", "training", "effort-training", "baking-only", "effort-drop", "in-a-pinch", "medicine", "other", "picky-healing", "type-protection",
];

// Every type, neutral to all but Ghost against Psychic, which Gen 1 made
// immune; past_damage_relations dates it as PokeAPI does.
function types(): [number, { name: string }][] {
	const none = { no_damage_to: [], half_damage_to: [], double_damage_to: [], no_damage_from: [], half_damage_from: [], double_damage_from: [] };
	const gen1 = { url: "/api/v2/generation/1/" };
	const record = (name: string) => {
		const [now, then] =
			name === "ghost"
				? [{ ...none, double_damage_to: [resource("psychic")] }, { ...none, no_damage_to: [resource("psychic")] }]
				: name === "psychic"
					? [{ ...none, double_damage_from: [resource("ghost")] }, { ...none, no_damage_from: [resource("ghost")] }]
					: [none, null];
		return {
			name,
			generation: { url: `/api/v2/generation/${name === "dark" || name === "steel" ? 2 : name === "fairy" ? 6 : 1}/` },
			damage_relations: now,
			past_damage_relations: then ? [{ generation: gen1, damage_relations: then }] : [],
		};
	};
	return [...TYPE_NAMES, "shadow"].map((name, i) => [i + 1, record(name)]);
}

const wildItem = (name: string) => ({ item: resource(name), version_details: [{ rarity: 5, version: resource("emerald") }] });

// PokeAPI records by path, as api-data lays them out: Farfetch'd, its Galarian
// form and Sirfetch'd, whose one evolution only the Galarian form can take.
function records(): Record<string, unknown> {
	const pokemon = (id: number, name: string, over: object = {}) => ({ ...bulbasaur, id, name, forms: [], sprites: sprites(id), ...over });
	const species = (id: number, name: string, varieties: [string, number][], over: object = {}) => ({
		...bulbasaurSpecies,
		id,
		name,
		evolution_chain: { url: "/api/v2/evolution-chain/35/" },
		varieties: varieties.map(([variety, varietyId], i) => ({
			is_default: i === 0,
			pokemon: resource(variety, `/api/v2/pokemon/${varietyId}/`),
		})),
		...over,
	});
	return {
		"pokemon-species": {
			results: [resource("farfetchd", "/api/v2/pokemon-species/83/"), resource("sirfetchd", "/api/v2/pokemon-species/865/")],
		},
		"pokemon-species/83": species(83, "farfetchd", [["farfetchd", 83], ["farfetchd-galar", 10166], ["farfetchd-gmax", 10900]]),
		"pokemon-species/865": species(865, "sirfetchd", [["sirfetchd", 865], ["sirfetchd-mega", 10901]]),
		"pokemon/83": pokemon(83, "farfetchd", { held_items: [wildItem("stick"), wildItem("nugget")] }),
		"pokemon/865": pokemon(865, "sirfetchd"),
		"pokemon/10166": pokemon(10166, "farfetchd-galar", { forms: [resource("farfetchd-galar", "/api/v2/pokemon-form/10335/")] }),
		"pokemon/10900": pokemon(10900, "farfetchd-gmax"),
		"pokemon/10901": pokemon(10901, "sirfetchd-mega", { types: [{ slot: 1, type: resource("steel") }] }),
		"pokemon-form/10335": {
			flavor_text_entries: [{ flavor_text: "It lives\nin Galar.", language: resource("en"), version: resource("sword") }],
		},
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
		...kind("move", [
			[33, move("tackle", "Tackle", { past_values: [{ type: null, power: 35, accuracy: 95, pp: null, version_group: resource("sun-moon") }] })],
			[136, move("high-jump-kick", "High Jump Kick")],
			[185, move("feint-attack", "Feint Attack")],
			[265, move("smelling-salts", "Smelling Salts")],
			[623, move("breakneck-blitz--special", "Breakneck Blitz")],
			[10001, move("shadow-rush", "Shadow Rush")],
		]),
		...kind("ability", [
			[65, ability("overgrow", "Overgrow", "Strengthens grass moves.")],
			[266, ability("as-one-glastrier", "As One", null)],
			[267, ability("as-one-spectrier", "As One", null)],
			[10001, ability("mountaineer", "Mountaineer", "Conquest only.", false)],
		]),
		...kind("item", [
			[92, item("nugget", "Nugget", "Sell for money.", { category: resource("loot") })],
			[236, item("stick", "Leek", "Raises\nFarfetch'd's critical rate.")],
			[1700, item("covert-cloak", "Covert Cloak", null, { game_indices: [{ generation: resource("generation-ix") }] })],
			[1900, item("covert-cloak", "Covert Cloak", null, { game_indices: [], flavor_text_entries: [] })],
			...["red-orb", "blue-orb", "adamant-crystal", "lustrous-globe", "griseous-core", "berry-juice"].map(
				(name, i): [number, { name: string }] => [300 + i, item(name, name, "Held.", { category: resource("gameplay") })],
			),
		]),
		...kind("item-category", HELD_CATEGORIES.map((name, i) => [
			i + 1,
			{
				name,
				pocket: resource("misc"),
				items: name === "held-items" ? [resource("stick", "/api/v2/item/236/"), resource("covert-cloak", "/api/v2/item/1700/"), resource("covert-cloak", "/api/v2/item/1900/")] : [],
			},
		])),
		...kind("type", types()),
	};
}

const build = (files: Record<string, unknown>, current: CurrentPack = {}, allowRemovals = false): BuildResult =>
	buildPack((path) => files[path], current, { allowRemovals });

function built(result: BuildResult) {
	if (!result.ok) throw new Error(`refused: ${JSON.stringify(result)}`);
	return result;
}

const refusal = { ok: false, missing: [], disappeared: [], sharedKeys: [] };

// A record of the fixture with some fields replaced.
const altered = (path: string, over: object, files = records()) => ({ ...files, [path]: { ...(files[path] as object), ...over } });

describe("buildPack", () => {
	it("gives every species and regional form a row, in the table's order, without its capture places", () => {
		const { rows } = (built(build(records()))).parts;
		expect(rows.map((r) => [r.pokemonName, r.id, r.dexNumber, r.generationId])).toEqual([
			["farfetchd", 83, 83, 1],
			["farfetchd-galar", 10166, 83, 8],
			["sirfetchd", 865, 865, 8],
		]);
		expect(rows.filter((r) => "encounterLocationsAllGens" in r)).toEqual([]);
	});

	it("reads each row's evolution stage from its own form's chain", () => {
		const { rows } = (built(build(records()))).parts;
		expect(rows.map((r) => [r.pokemonName, r.evolutionStages, r.isFinalStage])).toEqual([
			["farfetchd", 0, true],
			["farfetchd-galar", 1, false],
			["sirfetchd", 1, true],
		]);
	});

	it("groups capture places by generation and region, with how a place hands the Pokémon over", () => {
		// Red is a game the app shows no places for.
		expect((built(build(records()))).parts.encounters).toEqual([
			["farfetchd", 3, "kanto", ["kanto-route-12-area", "kanto-route-13-area", ["vermilion-city-area", "trade", "spearow"]]],
			["farfetchd", 4, "johto", [["johto-route-38-area", "gift"]]],
			["farfetchd", 4, null, ["nowhere-area"]],
		]);
	});

	it.each([
		"pokemon-species", "pokemon-species/83", "pokemon/865", "pokemon/10166", "pokemon/83/encounters", "evolution-chain/35", "location", "location/2",
		"pokemon/10900", "pokemon/10901", "pokemon-form/10335", "move", "move/33", "ability", "ability/65", "item", "item/92", "item/236", "item/300",
		"item-category", "item-category/3", "type", "type/14",
	])(
		"refuses when %s is missing, removals allowed or not",
		(path) => {
			const files = records();
			delete files[path];
			for (const allowRemovals of [false, true]) {
				expect(build(files, {}, allowRemovals)).toEqual({ ...refusal, missing: [path] });
			}
		},
	);

	it.each(["pokemon-species", "location", "move", "ability", "item", "item-category", "type"])("never reads a %s list without results as an empty one", (path) => {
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
		const current = (built(build(records()))).parts;
		const files = records();
		files["pokemon-species/83"] = { ...(files["pokemon-species/83"] as object), varieties: [] };
		expect(build(files, current)).toEqual({ ...refusal, disappeared: ["rows: farfetchd-galar"] });
		const allowed = built(build(files, current, true));
		expect(allowed.parts.rows.map((r) => r.pokemonName)).toEqual(["farfetchd", "sirfetchd"]);
		expect(allowed.summary[0].removed).toEqual(["farfetchd-galar"]);
	});

	it("sums up what was added, removed and changed in each part", () => {
		const current = (built(build(records()))).parts;
		const files = records();
		files["pokemon-species/865"] = { ...(files["pokemon-species/865"] as object), capture_rate: 90 };
		files["pokemon/865/encounters"] = [encounter("vermilion-city-area", "x", "walk")];
		files["pokemon/83/encounters"] = [
			encounter("kanto-route-12-area", "firered", "walk"),
			encounter("kanto-route-13-area", "firered", "gift"),
		];
		expect((built(build(files, current))).summary.filter((s) => ["rows", "encounters"].includes(s.part))).toEqual([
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
		expect(first.summary.map((s) => [s.part, s.total, s.added.length, s.removed.length, s.changed.length])).toEqual([
			["rows", 3, 3, 0, 0],
			["rowlessForms", 0, 0, 0, 0],
			["encounters", 3, 3, 0, 0],
			["learnsets", 9, 9, 0, 0],
			["flavorTexts", 3, 3, 0, 0],
			["chains", 2, 2, 0, 0],
			["forms", 3, 3, 0, 0],
			["moves", 4, 4, 0, 0],
			["abilities", 3, 3, 0, 0],
			["items", 9, 9, 0, 0],
			["typeChart", 3, 3, 0, 0],
			["imageExceptions", 0, 0, 0, 0],
		]);
		const again = built(build(records(), first.parts));
		expect(again.summary.filter((s) => s.added.length + s.removed.length + s.changed.length > 0)).toEqual([]);
	});

	it("groups each learnset by game and method, with a level only where there is one", () => {
		const moves = (name: string, details: [group: string, method: string, level: number][]) => ({
			move: resource(name),
			version_group_details: details.map(([group, method, level]) => ({
				level_learned_at: level,
				move_learn_method: resource(method),
				version_group: resource(group),
			})),
		});
		const files = altered("pokemon/865", {
			moves: [
				moves("vine-whip", [["emerald", "level-up", 13], ["red-blue", "level-up", 13]]),
				moves("tackle", [["emerald", "level-up", 1], ["emerald", "machine", 0], ["platinum", "level-up", 5], ["emerald", "level-up", 1]]),
				moves("meteor-assault", [["emerald", "level-up", 0]]),
				moves("cut", [["emerald", "machine", 0]]),
			],
		});
		const { learnsets } = (built(build(files))).parts;
		// Red/Blue is a game the app shows no moves for.
		expect(learnsets.filter(([name]) => name === "sirfetchd")).toEqual([
			["sirfetchd", "emerald", { "level-up": ["meteor-assault", [1, "tackle"], [13, "vine-whip"]], machine: ["cut", "tackle"] }],
			["sirfetchd", "platinum", { "level-up": [[5, "tackle"]] }],
		]);
	});

	it("gives a regional form its own Pokédex text where it has some, else its species'", () => {
		expect((built(build(records()))).parts.flavorTexts).toEqual([
			["farfetchd", { firered: "It can go for days without eating a single morsel." }],
			["farfetchd-galar", { firered: "It can go for days without eating a single morsel.", sword: "It lives in Galar." }],
			["sirfetchd", { firered: "It can go for days without eating a single morsel." }],
		]);
	});

	it("holds each evolution chain once, with the Pokémon that show it and no empty fields", () => {
		expect((built(build(records()))).parts.chains).toEqual([
			[[83], { id: 83, dexNumber: 83, name: "farfetchd" }],
			[
				[865, 10166],
				{
					id: 10166,
					dexNumber: 83,
					name: "farfetchd",
					formLabel: "Galarian",
					children: [{ id: 865, dexNumber: 865, name: "sirfetchd", trigger: "three-critical-hits" }],
				},
			],
		]);
	});

	it("holds a chain member without a row whole, its row fields in a part of their own", () => {
		const files: Record<string, unknown> = altered("evolution-chain/35", {
			chain: {
				species: resource("farfetchd", "/api/v2/pokemon-species/83/"),
				evolution_details: [],
				evolves_to: [
					{
						species: resource("sirfetchd", "/api/v2/pokemon-species/865/"),
						evolution_details: ["sirfetchd", "sirfetchd-dusk"].map((form) => ({ min_level: 20, evolved_pokemon_form: resource(form, "/api/v2/pokemon-form/999/"), is_default: form === "sirfetchd" })),
						evolves_to: [],
					},
				],
			},
		});
		files["pokemon-species/865"] = (altered("pokemon-species/865", {
			varieties: [["sirfetchd", 865], ["sirfetchd-dusk", 10902], ["sirfetchd-dusk-gmax", 10903]].map(([name, id]) => ({ is_default: id === 865, pokemon: resource(String(name), `/api/v2/pokemon/${id}/`) })),
		}) as Record<string, unknown>)["pokemon-species/865"];
		expect(build(files)).toEqual({ ...refusal, missing: ["pokemon/10902"] });
		files["pokemon/10902"] = {
			...bulbasaur, id: 10902, name: "sirfetchd-dusk", sprites: { ...sprites(10902), front_shiny: null }, types: [{ slot: 1, type: resource("dark") }], held_items: [wildItem("nugget")],
		};
		expect(build(files)).toEqual({ ...refusal, missing: ["pokemon/10903"] });
		files["pokemon/10903"] = { ...bulbasaur, id: 10903, name: "sirfetchd-dusk-gmax", sprites: sprites(10903) };
		files["pokemon/83"] = { ...(files["pokemon/83"] as object), held_items: [] };

		const { parts, imageExceptions } = built(build(files));

		expect(parts.rows.map((r) => r.pokemonName)).toEqual(["farfetchd", "farfetchd-galar", "sirfetchd"]);
		expect(parts.rowlessForms.map((r) => [r.id, r.dexNumber, r.name, r.pokemonName, r.formLabel, r.typesAllGens.current, r.evolutionStages, r.isFinalStage])).toEqual([
			// Named as its evolution card is.
			[10902, 865, "sirfetchd", "sirfetchd-dusk", "dusk", ["dark"], 1, true],
		]);
		const [usedBy] = parts.chains.find(([ids]) => ids.includes(10902)) ?? [];
		expect(usedBy).toEqual([83, 865, 10902]);
		const movesOf = (name: string) => parts.learnsets.filter(([n]) => n === name).map(([, ...rest]) => rest);
		expect(movesOf("sirfetchd-dusk").length).toBeGreaterThan(0);
		expect(movesOf("sirfetchd-dusk")).toEqual(movesOf("sirfetchd"));
		expect(parts.flavorTexts.map(([name]) => name)).toEqual(["farfetchd", "farfetchd-galar", "sirfetchd", "sirfetchd-dusk"]);
		expect(parts.forms.find((f) => f.pokemonName === "sirfetchd-dusk")?.gigantamaxForms).toEqual([{ key: "sirfetchd-dusk-gmax", label: "Gigantamax", id: 10903 }]);
		// Held by it alone, and every image of its own screen is checked.
		expect(parts.items.map((i) => i.name)).toContain("nugget");
		expect(imageExceptions).toEqual({ "images/10902-shiny.png": null });
	});

	it("doesn't count a link with no method as an evolution (Phione, which Manaphy breeds)", () => {
		const { parts } = built(build(altered("evolution-chain/35", {
			chain: {
				species: resource("farfetchd", "/api/v2/pokemon-species/83/"),
				evolution_details: [],
				evolves_to: [{ species: resource("sirfetchd", "/api/v2/pokemon-species/865/"), evolution_details: [], evolves_to: [] }],
			},
		})));
		expect(parts.rows.map((r) => [r.pokemonName, r.evolutionStages, r.isFinalStage])).toEqual([
			["farfetchd", 0, true], ["farfetchd-galar", 0, true], ["sirfetchd", 0, true],
		]);
		const line = (id: number) => parts.chains.filter(([usedBy]) => usedBy.includes(id)).map(([, chain]) => [chain.id, chain.children]);
		expect(line(83)).toEqual([[83, undefined]]);
		expect(line(865)).toEqual([[865, undefined]]);
	});

	// Basculin's three stripes, of which only the white one evolves: PokeAPI
	// gates both routes on it. The names are ALTERNATE_FORMS' own.
	function basculinRecords(): Record<string, unknown> {
		const varieties = (names: [string, number][]) =>
			names.map(([name, id], i) => ({ is_default: i === 0, pokemon: resource(name, `/api/v2/pokemon/${id}/`) }));
		const species = (id: number, name: string, names: [string, number][]) => ({
			...bulbasaurSpecies, id, name, evolution_chain: { url: "/api/v2/evolution-chain/280/" }, varieties: varieties(names),
		});
		const pokemon = (id: number, name: string) => ({
			...bulbasaur, id, name, sprites: sprites(id), forms: [resource(name, `/api/v2/pokemon-form/${id}/`)],
		});
		const text = (flavor_text: string) => ({ flavor_text_entries: [{ flavor_text, language: resource("en"), version: resource("sword") }] });
		const route = (to: string) => ({
			trigger: resource("recoil-damage"),
			required_pokemon_form: resource("basculin-white-striped", "/api/v2/pokemon-form/10247/"),
			evolved_pokemon_form: resource(to, "/api/v2/pokemon-form/999/"),
		});
		return {
			...records(),
			"pokemon-species": {
				results: [resource("basculin", "/api/v2/pokemon-species/550/"), resource("basculegion", "/api/v2/pokemon-species/902/")],
			},
			"pokemon-species/550": species(550, "basculin", [["basculin-red-striped", 550], ["basculin-blue-striped", 10016], ["basculin-white-striped", 10247]]),
			"pokemon-species/902": species(902, "basculegion", [["basculegion-male", 902], ["basculegion-female", 10248]]),
			"pokemon/550": pokemon(550, "basculin-red-striped"),
			"pokemon/10016": pokemon(10016, "basculin-blue-striped"),
			"pokemon/10247": pokemon(10247, "basculin-white-striped"),
			"pokemon/902": pokemon(902, "basculegion-male"),
			"pokemon/10248": pokemon(10248, "basculegion-female"),
			"pokemon-form/10016": text("Blue."),
			"pokemon-form/10247": text("White."),
			"pokemon-form/10248": text("Female."),
			"pokemon/550/encounters": [],
			"pokemon/902/encounters": [],
			"evolution-chain/280": {
				id: 280,
				chain: {
					species: resource("basculin", "/api/v2/pokemon-species/550/"),
					evolution_details: [],
					evolves_to: [{
						species: resource("basculegion", "/api/v2/pokemon-species/902/"),
						evolution_details: [route("basculegion-male"), route("basculegion-female")],
						evolves_to: [],
					}],
				},
			},
		};
	}

	it("gives an alternate form a row after its default form's, both under their own names", () => {
		const { parts } = built(build(basculinRecords()));
		expect(parts.rows.map((r) => [r.id, r.dexNumber, r.name, r.pokemonName, r.formLabel, r.generationId])).toEqual([
			[550, 550, "basculin", "basculin-red-striped", "Red-Striped", 5],
			[10016, 550, "basculin", "basculin-blue-striped", "Blue-Striped", 5],
			[10247, 550, "basculin", "basculin-white-striped", "White-Striped", 8],
			[902, 902, "basculegion", "basculegion-male", "Male", 8],
			[10248, 902, "basculegion", "basculegion-female", "Female", 8],
		]);
		expect(parts.rowlessForms).toEqual([]);
		expect(parts.flavorTexts.map(([name, texts]) => [name, texts.sword])).toContainEqual(["basculin-white-striped", "White."]);
	});

	it("counts a gate on a form with a row for every form, the default ones included", () => {
		const { parts } = built(build(basculinRecords()));
		const shown = (id: number) => {
			const [, chain] = parts.chains.find(([usedBy]) => usedBy.includes(id)) ?? [];
			return [chain?.id, chain?.formLabel, (chain?.children ?? []).map((c) => [c.id, c.formLabel])];
		};
		const both = [[902, "male"], [10248, "female"]];
		// Only the white stripe evolves, so both Basculegion's line starts there.
		for (const id of [10247, 902, 10248]) expect(shown(id)).toEqual([10247, "White-Striped", both]);
		expect(shown(550)).toEqual([550, "Red-Striped", []]);
		expect(shown(10016)).toEqual([10016, "Blue-Striped", []]);
		const stage = (id: number) => parts.rows.filter((r) => r.id === id).map((r) => [r.evolutionStages, r.isFinalStage]);
		expect([550, 10016, 10247, 902].map(stage)).toEqual([[[0, true]], [[0, true]], [[1, false]], [[1, true]]]);
	});

	it("doesn't count a form as disappeared when it gains a row", () => {
		const { parts } = built(build(basculinRecords()));
		const current = { rowlessForms: parts.rows.filter((r) => r.id === 10248) };
		expect(build(basculinRecords(), current).ok).toBe(true);
	});

	it("holds each Pokémon's breeding data and its Mega and Gigantamax forms", () => {
		const { forms } = (built(build(records()))).parts;
		expect(forms.map((f) => [f.pokemonName, f.eggGroups, f.genderRate])).toEqual([
			["farfetchd", ["monster", "plant"], 1],
			["farfetchd-galar", ["monster", "plant"], 1],
			["sirfetchd", ["monster", "plant"], 1],
		]);
		expect(forms.map((f) => f.gigantamaxForms)).toEqual([[{ key: "farfetchd-gmax", label: "Gigantamax", id: 10900 }], [], []]);
		expect(forms.map((f) => f.megaForms.map((m) => [m.key, m.label, m.id, m.typesAllGens.current, m.statsAllGens.current.hp, m.abilitiesAllGens.current.length]))).toEqual([
			[], [], [["sirfetchd-mega", "Mega", 10901, ["steel"], 45, 2]],
		]);
	});

	it("holds a move's names and details in one record, without Z-move copies and shadow moves", () => {
		const { moves } = (built(build(records()))).parts;
		expect(moves.map((m) => [m.name, m.label, m.oldNames])).toEqual([
			["feint-attack", "Feint Attack", ["Faint Attack"]],
			["high-jump-kick", "High Jump Kick", ["Hi Jump Kick"]],
			["smelling-salts", "Smelling Salts", ["SmellingSalt"]],
			["tackle", "Tackle", undefined],
		]);
		expect(moves[3]).toEqual({
			name: "tackle", label: "Tackle", type: "normal", category: "physical", power: 40, accuracy: 100, pp: 35,
			pastValues: [{ versionGroup: "sun-moon", type: null, power: 35, accuracy: 95, pp: null }],
			description: "Hits hard.",
		});
	});

	it("holds an ability's names and description in one record, main-series ones only", () => {
		expect((built(build(records()))).parts.abilities).toEqual([
			{ name: "as-one-glastrier", label: "As One", description: null },
			{ name: "as-one-spectrier", label: "As One", description: null },
			{ name: "overgrow", label: "Overgrow", description: "Strengthens grass moves." },
		]);
	});

	it("holds both texts of an item a Team member can hold, and one held only in the wild without the second", () => {
		const { items } = (built(build(records()))).parts;
		const named = (name: string) => items.filter((i) => i.name === name);
		expect(named("stick")).toEqual([{
			name: "stick", label: "Leek", description: "Raises\nFarfetch'd's critical rate.",
			holdable: { generation: 3, category: "held-items", effect: "Raises Farfetch'd's critical rate." },
		}]);
		// Listed under two ids: the copy with game indices.
		expect(named("covert-cloak")).toEqual([{
			name: "covert-cloak", label: "Covert Cloak", description: null,
			holdable: { generation: 9, category: "held-items", effect: "The newest text." },
		}]);
		expect(named("nugget")).toEqual([{ name: "nugget", label: "Nugget", description: "Sell for money." }]);
	});

	it("holds the type chart by era", () => {
		const { typeChart } = (built(build(records()))).parts;
		expect(typeChart.map((era) => [era.generations, era.types.length, era.chart.ghost])).toEqual([
			[[1], 15, { psychic: 0 }],
			[[2, 3, 4, 5], 17, { psychic: 2 }],
			[[6, 7, 8, 9], 18, { psychic: 2 }],
		]);
	});

	it("lists only the images whose URL doesn't follow from the id or name, missing ones included", () => {
		expect((built(build(records()))).imageExceptions).toEqual({});
		const own = sprites(10901);
		const files = altered("pokemon/10901", {
			sprites: { ...own, front_default: "https://example.com/odd.png", other: { ...own.other, home: { front_default: null, front_shiny: null }, "official-artwork": { ...own.other["official-artwork"], front_shiny: null } } },
		}, altered("item/236", { sprites: { default: null } }));
		const { imageExceptions, summary } = built(build(files));
		expect(imageExceptions).toEqual({
			"images/sirfetchd-mega-sprite.png": "https://example.com/odd.png",
			"images/sirfetchd-mega-shiny-artwork.png": null,
			// The artwork stands in for a missing HOME render.
			"images/sirfetchd-mega-home.png": own.other["official-artwork"].front_default,
			"images/sirfetchd-mega-shiny-home.png": null,
			"items/stick.png": null,
		});
		expect(summary[summary.length - 1].total).toBe(5);
	});

	it("refuses when a move, ability or item of the current pack has disappeared, unless removals are allowed", () => {
		const { parts } = built(build(records()));
		const current = {
			moves: [...parts.moves, { ...parts.moves[0], name: "gone-move" }],
			abilities: [...parts.abilities, { ...parts.abilities[0], name: "gone-ability" }],
			items: [...parts.items, { ...parts.items[0], name: "gone-item" }],
		};
		expect(build(records(), current)).toEqual({
			...refusal,
			disappeared: ["moves: gone-move", "abilities: gone-ability", "items: gone-item"],
		});
		expect((built(build(records(), current, true))).parts.moves.length).toBe(4);
	});

	it("refuses when a form without a row has disappeared, unless removals are allowed", () => {
		const { parts } = built(build(records()));
		const current = { rowlessForms: [{ ...parts.rows[0], pokemonName: "gone-form" }] };
		expect(build(records(), current)).toEqual({ ...refusal, disappeared: ["rowlessForms: gone-form"] });
		expect((built(build(records(), current, true))).parts.rowlessForms).toEqual([]);
	});

	it("refuses when an item still held in the wild is no longer one a Team member can hold", () => {
		const current = (built(build(records()))).parts;
		const files = altered("item-category/1", { items: [] });
		expect(build(files, { items: current.items.filter((i) => i.name === "stick") })).toEqual({
			...refusal,
			disappeared: ["items: stick, as one a Team member can hold"],
		});
	});

	it.each<[string, string, string, string]>([
		["moves", "move/33", "Hi-Jump Kick", "moves: hijumpkick: high-jump-kick and tackle"],
		["abilities", "ability/65", "As One", "abilities: asone: as-one-glastrier and as-one-spectrier and overgrow"],
		["items", "item/92", "Covert Cloak", "items: covertcloak: covert-cloak and nugget"],
	])("refuses two %s that share a name, removals allowed or not", (_what, path, label, shared) => {
		for (const allowRemovals of [false, true]) {
			const result = build(altered(path, { names: english(label) }), {}, allowRemovals);
			expect(result.ok ? [] : result.sharedKeys.filter((key) => !key.includes("allowed for"))).toEqual([shared]);
		}
	});

	it("sums up a change in the other parts by what changed", () => {
		const { parts } = built(build(records()));
		const files = altered("move/33", { power: 50 }, altered("pokemon-form/10335", { flavor_text_entries: [] }));
		files["pokemon/865"] = { ...(files["pokemon/865"] as object), moves: [] };
		const { summary } = built(build(files, parts));
		const changes = Object.fromEntries(summary.map((s) => [s.part, [...s.changed, ...s.removed]]));
		expect(changes.moves).toEqual(["tackle: power 40 -> 50"]);
		expect(changes.flavorTexts).toEqual(['farfetchd-galar: sword "It lives in Galar." -> undefined']);
		expect(changes.learnsets).toEqual(["sirfetchd, firered-leafgreen", "sirfetchd, emerald", "sirfetchd, legends-za"]);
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
	it("holds one JSON record per line and reads back the same, in every part", () => {
		for (const lines of Object.values((built(build(records()))).parts) as unknown[][]) {
			const text = serializePart(lines);
			expect(text.split("\n").length).toBe(lines.length + 1);
			expect(parsePart(text)).toEqual(lines);
		}
	});
});
