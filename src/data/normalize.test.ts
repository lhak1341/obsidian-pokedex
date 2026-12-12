import { describe, expect, it } from "vitest";
import { MOVE_VERSION_GROUPS } from "./constants";
import overrides from "./evolutionStageOverrides.json";
import {
	canonicalizeEvolutionChain,
	collectChainIds,
	normalizeDatedStats,
	deriveGigantamaxForms,
	deriveMegaForms,
	deriveRegionalForms,
	describeEvolutionRequirement,
	evolutionFamilyDepth,
	evolutionReachByForm,
	extractFlavorTexts,
	inferAncestorFormSuffix,
	nextEvolutionLevels,
	normalizeEvolutionChain,
	evolutionChainPredatesDefaults,
	normalizeEvolutionChainForViewed,
	resolveEvolutionVarietyIds,
	type SpeciesVariety,
	normalizeHeldItemDetails,
	normalizeMoveDetail,
	normalizeMoves,
	resolveRegionalFormSuffix,
	sortBySlot,
	toEntry,
	storedMovesAreStale,
	withFormFlavorTexts,
	toStoredPokemon,
	toTableRow,
} from "./normalize";
import type { EvolutionNode, RawEvolutionChain, RawEvolutionChainLink, RawMove, RawPokemon, RawSpecies, StoredPokemon } from "./types";
import bulbasaurChain from "./__fixtures__/bulbasaur-evolution-chain.json";
import liveChains from "./__fixtures__/evolution-chains-2026-11.json";
import bulbasaurSpecies from "./__fixtures__/bulbasaur-species.json";
import { bulbasaur } from "./__fixtures__/fakes";
import { scopeToActiveGen } from "../utils/activeGenScope";

// PokeAPI's /pokemon shape, and the record the cache holds and normalize reads.
const rawPokemon = bulbasaur;
const pokemon = toStoredPokemon(rawPokemon);
const species: RawSpecies = bulbasaurSpecies;
const chain = bulbasaurChain as unknown as RawEvolutionChain;

describe("normalizeHeldItemDetails", () => {
	it("returns an empty list for a species with no wild held items", () => {
		expect(normalizeHeldItemDetails(pokemon.held_items)).toEqual([]);
	});

	it("extracts item names with their per-version rarities, tagged by generation", () => {
		const heldItemsAllGens = [
			{ item: { name: "oran-berry", url: "" }, version_details: [{ rarity: 50, version: { name: "ruby", url: "" } }] },
			{ item: { name: "leftovers", url: "" }, version_details: [{ rarity: 5, version: { name: "emerald", url: "" } }] },
		];
		expect(normalizeHeldItemDetails(heldItemsAllGens)).toEqual([
			{ name: "oran-berry", rarities: [{ value: 50, generationId: 3 }] },
			{ name: "leftovers", rarities: [{ value: 5, generationId: 3 }] },
		]);
	});

	it("drops an item that only exists in an out-of-scope generation (e.g. Parasect's Balm Mushroom, Gen 5 only)", () => {
		const heldItemsAllGens = [
			{ item: { name: "tiny-mushroom", url: "" }, version_details: [{ rarity: 50, version: { name: "platinum", url: "" } }] },
			{ item: { name: "balm-mushroom", url: "" }, version_details: [{ rarity: 1, version: { name: "black", url: "" } }] },
		];
		expect(normalizeHeldItemDetails(heldItemsAllGens, ["platinum"])).toEqual([
			{ name: "tiny-mushroom", rarities: [{ value: 50, generationId: 4 }] },
		]);
	});

	it("keeps only distinct (rarity, generation) pairs from in-scope versions, dropping items with none left", () => {
		const heldItemsAllGens = [
			{
				item: { name: "tiny-mushroom", url: "" },
				version_details: [
					{ rarity: 50, version: { name: "ruby", url: "" } },
					{ rarity: 50, version: { name: "emerald", url: "" } },
					{ rarity: 100, version: { name: "black", url: "" } }, // out of scope, ignored
				],
			},
			{
				item: { name: "balm-mushroom", url: "" },
				version_details: [{ rarity: 1, version: { name: "black", url: "" } }], // entirely out of scope
			},
		];
		expect(normalizeHeldItemDetails(heldItemsAllGens, ["ruby", "emerald"])).toEqual([
			{ name: "tiny-mushroom", rarities: [{ value: 50, generationId: 3 }] },
		]);
	});

	it("keeps rarities from different generations as separate entries", () => {
		const heldItemsAllGens = [
			{
				item: { name: "oran-berry", url: "" },
				version_details: [
					{ rarity: 50, version: { name: "ruby", url: "" } },
					{ rarity: 30, version: { name: "platinum", url: "" } },
				],
			},
		];
		expect(normalizeHeldItemDetails(heldItemsAllGens, ["ruby", "platinum"])).toEqual([
			{
				name: "oran-berry",
				rarities: [
					{ value: 50, generationId: 3 },
					{ value: 30, generationId: 4 },
				],
			},
		]);
	});
});

describe("normalizeDatedStats", () => {
	it("maps PokeAPI stat names to camelCase keys, and drops Gen 1's Special entry", () => {
		expect(normalizeDatedStats(pokemon, "base_stat")).toEqual({
			current: { hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 },
			past: [],
		});
	});
});

describe("normalizeMoves", () => {
	it("keeps only moves in the requested version groups", () => {
		const moves = normalizeMoves(pokemon.moves, ["firered-leafgreen", "emerald"]);
		const names = moves.map((m) => m.name);
		expect(names).toContain("tackle");
		expect(names).toContain("vine-whip");
		expect(names).toContain("razor-wind"); // emerald-only egg move
		expect(names).not.toContain("solar-beam"); // black-white only
	});

	it("sorts level-up moves by level before other methods", () => {
		const moves = normalizeMoves(pokemon.moves, ["firered-leafgreen", "emerald"]);
		const levelUpMoves = moves.filter((m) => m.learnMethod === "level-up");
		expect(levelUpMoves.map((m) => m.name)).toEqual(["tackle", "vine-whip", "vine-whip"]);
	});

	it("keeps a move's entry for each version group separately, even at the same level", () => {
		const moves = normalizeMoves(pokemon.moves, ["firered-leafgreen", "emerald"]);
		const vineWhips = moves.filter((m) => m.name === "vine-whip");
		expect(vineWhips.map((m) => m.versionGroup).sort()).toEqual(["emerald", "firered-leafgreen"]);
	});

	it("returns an empty list when no version group matches", () => {
		expect(normalizeMoves(pokemon.moves, ["the-teal-mask"])).toEqual([]);
	});
});

describe("toStoredPokemon", () => {
	const groups = ["firered-leafgreen", "emerald"];
	const moveKey = (name: string, method: string, level: number, group: string) => `${name}|${method}|${level}|${group}`;

	it("keeps only details in the requested version groups", () => {
		const stored = toStoredPokemon(rawPokemon, groups);
		for (const entry of stored.moves) {
			for (const [group] of entry.details) expect(groups).toContain(group);
		}
	});

	it("drops a move entirely once it has no detail left", () => {
		const stored = toStoredPokemon(rawPokemon, groups);
		expect(stored.moves.some((m) => m.name === "solar-beam")).toBe(false); // black-white only
	});

	it("keeps every move detail normalizeMoves reads", () => {
		const expected = new Set<string>();
		for (const entry of rawPokemon.moves) {
			for (const d of entry.version_group_details) {
				if (!MOVE_VERSION_GROUPS.includes(d.version_group.name)) continue;
				expected.add(moveKey(entry.move.name, d.move_learn_method.name, d.level_learned_at, d.version_group.name));
			}
		}
		const actual = normalizeMoves(toStoredPokemon(rawPokemon).moves)
			.map((m) => moveKey(m.name, m.learnMethod, m.levelLearnedAt, m.versionGroup));
		expect(expected.size).toBeGreaterThan(0);
		expect(actual.sort()).toEqual([...expected].sort());
	});

	it("leaves every field but moves as PokeAPI sent it", () => {
		const { moves: _rawMoves, ...rawRest } = rawPokemon;
		const { moves: _storedMoves, moveVersionGroups: _kept, ...storedRest } = toStoredPokemon(rawPokemon);
		expect(storedRest).toEqual(rawRest);
	});

	it("records the version groups it kept, which storedMovesAreStale checks against", () => {
		const stored = toStoredPokemon(rawPokemon, groups);
		expect(stored.moveVersionGroups).toEqual(groups);
		expect(storedMovesAreStale(stored, groups)).toBe(false);
		expect(storedMovesAreStale(stored, [...groups, "legends-za"])).toBe(true);
		expect(storedMovesAreStale(toStoredPokemon(rawPokemon))).toBe(false);
	});

	it("leaves a record without the marker stale (PokeAPI's move shape, or written before it)", () => {
		const { moveVersionGroups: _kept, ...unmarked } = toStoredPokemon(rawPokemon);
		expect(storedMovesAreStale(unmarked)).toBe(true);
		expect(storedMovesAreStale(rawPokemon)).toBe(true);
	});
});

describe("withFormFlavorTexts", () => {
	it("lets a form's own entry win per tab and keeps the species' text for the rest", () => {
		const merged = withFormFlavorTexts({ firered: "Species FireRed.", "sun-moon": "Species Sun." }, [
			{ flavor_text: "Form\fSun.", language: { name: "en", url: "" }, version: { name: "sun", url: "" } },
		]);
		expect(merged).toEqual({ firered: "Species FireRed.", "sun-moon": "Form Sun." });
	});
});

describe("extractFlavorTexts", () => {
	it("keys results by tab, using the first matching version per tab", () => {
		expect(extractFlavorTexts(species).firered).toContain("without eating");
	});

	it("strips newline/formfeed characters", () => {
		const texts = extractFlavorTexts(species);
		expect(Object.values(texts).join("")).not.toMatch(/[\n\f\r]/);
	});

	it("omits a tab when the species has no matching version for it", () => {
		// Fixture only carries "red" and "firered" entries — "red" isn't any
		// tab's version, so only the firered tab should be populated.
		// (Not `toEqual({ firered: expect.any(String) })` — vitest types
		// expect.any's return as `any`, which trips
		// @typescript-eslint/no-unsafe-assignment, and this repo's eslint
		// config blocks disabling any rule via inline comment.)
		const texts = extractFlavorTexts(species);
		expect(Object.keys(texts)).toEqual(["firered"]);
		expect(typeof texts.firered).toBe("string");
	});
});

describe("normalizeEvolutionChain", () => {
	it("walks the full branch and extracts evolution triggers", () => {
		const node = normalizeEvolutionChain(chain.chain);
		expect(node.name).toBe("bulbasaur");
		expect(node.children[0].name).toBe("ivysaur");
		expect(node.children[0].minLevel).toBe(16);
		expect(node.children[0].children[0].name).toBe("venusaur");
		expect(node.children[0].children[0].minLevel).toBe(32);
	});

	// Meowth-shaped: two evolution_details entries on the same evolves_to
	// node, one for the regular line (Lv. 28), one form-divergent (Alolan,
	// friendship) — verified live against the real Meowth evolution-chain
	// response.
	function evolutionDetail(overrides: Partial<RawEvolutionChainLink["evolution_details"][number]>) {
		return {
			min_level: null, trigger: null, item: null, min_happiness: null, time_of_day: "",
			held_item: null, min_beauty: null, relative_physical_stats: null, location: null,
			known_move: null, party_species: null, gender: null, trade_species: null,
			needs_overworld_rain: false, turn_upside_down: false, base_form: null, evolved_form: null, region: null, min_damage_taken: null,
			used_move: null, min_move_count: null, min_steps: null, needs_multiplayer: false,
			...overrides,
		};
	}
	const meowthChain: RawEvolutionChainLink = {
		species: { name: "meowth", url: "https://pokeapi.co/api/v2/pokemon-species/52/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "persian", url: "https://pokeapi.co/api/v2/pokemon-species/53/" },
				evolution_details: [
					evolutionDetail({ min_level: 28, trigger: { name: "level-up", url: "" } }),
					evolutionDetail({
						min_happiness: 160,
						trigger: { name: "level-up", url: "" },
						base_form: { name: "meowth-alola", url: "https://pokeapi.co/api/v2/pokemon/10107/" },
						evolved_form: { name: "persian-alola", url: "https://pokeapi.co/api/v2/pokemon/10108/" },
					}),
				],
				evolves_to: [],
			},
		],
	};

	it("picks the base (null base_form) entry when no context is given", () => {
		const node = normalizeEvolutionChain(meowthChain);
		expect(node.id).toBe(52);
		expect(node.children[0].minLevel).toBe(28);
		expect(node.children[0].minHappiness).toBeNull();
		expect(node.children[0].id).toBe(53);
	});

	it("picks the form-matching entry and resolves the variety's own id when a context is given", () => {
		const node = normalizeEvolutionChain(meowthChain, {
			formSuffix: "alola",
			ownFormSuffix: "alola",
			rootId: 10107,
			speciesName: "meowth",
		});
		expect(node.id).toBe(10107);
		expect(node.children[0].minLevel).toBeNull();
		expect(node.children[0].minHappiness).toBe(160);
		expect(node.children[0].id).toBe(10108);
	});

	// Muk-shaped: the viewed regional variety is the *evolved* stage, not the
	// chain's structural root (unlike Meowth/Vulpix/Rattata) — Grimer only
	// turns out to be "Alolan" by seeing which entry leads to "muk-alola".
	const grimerChain: RawEvolutionChainLink = {
		species: { name: "grimer", url: "https://pokeapi.co/api/v2/pokemon-species/88/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "muk", url: "https://pokeapi.co/api/v2/pokemon-species/89/" },
				evolution_details: [
					evolutionDetail({ min_level: 38, trigger: { name: "level-up", url: "" } }),
					evolutionDetail({
						min_level: 38,
						trigger: { name: "level-up", url: "" },
						base_form: { name: "grimer-alola", url: "https://pokeapi.co/api/v2/pokemon/10123/" },
						evolved_form: { name: "muk-alola", url: "https://pokeapi.co/api/v2/pokemon/10124/" },
					}),
				],
				evolves_to: [],
			},
		],
	};

	it("resolves the ancestor's own variety when the viewed species is the evolved stage", () => {
		const node = normalizeEvolutionChain(grimerChain, {
			formSuffix: "alola",
			ownFormSuffix: "alola",
			rootId: 10124,
			speciesName: "muk",
		});
		expect(node.name).toBe("grimer");
		expect(node.id).toBe(10123);
		expect(node.formLabel).toBe("Alolan");
		expect(node.children[0].name).toBe("muk");
		expect(node.children[0].id).toBe(10124);
		expect(node.children[0].formLabel).toBe("Alolan");
	});

	// Exeggutor/Marowak-shaped: PokeAPI's evolution_details carry no
	// base_form/evolved_form distinction at all for these two, so the
	// ancestor's own variety can't be recovered — but the viewed (evolved)
	// node itself must still resolve correctly rather than defaulting.
	const exeggcuteChain: RawEvolutionChainLink = {
		species: { name: "exeggcute", url: "https://pokeapi.co/api/v2/pokemon-species/102/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "exeggutor", url: "https://pokeapi.co/api/v2/pokemon-species/103/" },
				evolution_details: [evolutionDetail({ item: { name: "leaf-stone", url: "" } })],
				evolves_to: [],
			},
		],
	};

	it("still resolves the viewed evolved node when PokeAPI can't disambiguate the ancestor", () => {
		const node = normalizeEvolutionChain(exeggcuteChain, {
			formSuffix: "alola",
			ownFormSuffix: "alola",
			rootId: 10121,
			speciesName: "exeggutor",
		});
		expect(node.name).toBe("exeggcute");
		expect(node.id).toBe(102);
		expect(node.formLabel).toBeNull();
		expect(node.children[0].name).toBe("exeggutor");
		expect(node.children[0].id).toBe(10121);
		expect(node.children[0].formLabel).toBe("Alolan");
	});

	// Yamask-shaped (Gen 8): TWO sibling children, not one node with two
	// entries — Cofagrigus (plain, no base_form entry at all) and Runerigus
	// (base_form "yamask-galar" only, plus min_damage_taken/take-damage) —
	// verified live against the real Yamask evolution-chain response.
	// Regular Yamask can only reach Cofagrigus; Galarian Yamask can only
	// reach Runerigus, never both, and never the wrong one via fallback.
	const yamaskChain: RawEvolutionChainLink = {
		species: { name: "yamask", url: "https://pokeapi.co/api/v2/pokemon-species/562/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "cofagrigus", url: "https://pokeapi.co/api/v2/pokemon-species/563/" },
				evolution_details: [evolutionDetail({ min_level: 34, trigger: { name: "level-up", url: "" } })],
				evolves_to: [],
			},
			{
				species: { name: "runerigus", url: "https://pokeapi.co/api/v2/pokemon-species/867/" },
				evolution_details: [
					evolutionDetail({
						min_damage_taken: 49,
						trigger: { name: "take-damage", url: "" },
						base_form: { name: "yamask-galar", url: "https://pokeapi.co/api/v2/pokemon/10179/" },
					}),
				],
				evolves_to: [],
			},
		],
	};

	// Qwilfish-hisui-shaped (Hisuian forms): a single child (Overqwil) whose
	// entries are ALL base_form "qwilfish-hisui" (no plain Qwilfish evolution
	// exists at all) with a use-move trigger carrying used_move/min_move_count
	// instead of any level/item condition — verified live against the real
	// /evolution-chain/106 response (three entries share the same base_form,
	// differing only by version_group; .find() picks the first, which happens
	// to be the legends-arceus/strong-style-move one — exactly the game this
	// Hisuian row represents).
	const qwilfishChain: RawEvolutionChainLink = {
		species: { name: "qwilfish", url: "https://pokeapi.co/api/v2/pokemon-species/211/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "overqwil", url: "https://pokeapi.co/api/v2/pokemon-species/904/" },
				evolution_details: [
					evolutionDetail({
						trigger: { name: "strong-style-move", url: "" },
						used_move: { name: "barb-barrage", url: "" },
						min_move_count: 20,
						base_form: { name: "qwilfish-hisui", url: "https://pokeapi.co/api/v2/pokemon/10234/" },
					}),
				],
				evolves_to: [],
			},
		],
	};

	it("normalizes a use-move evolution's used_move/min_move_count (Hisuian Qwilfish -> Overqwil)", () => {
		const node = normalizeEvolutionChain(qwilfishChain, {
			formSuffix: "hisui",
			ownFormSuffix: "hisui",
			rootId: 10234,
			speciesName: "qwilfish",
		});
		expect(node.children.map((c) => c.name)).toEqual(["overqwil"]);
		expect(node.children[0].usedMove).toBe("barb-barrage");
		expect(node.children[0].minMoveCount).toBe(20);
		expect(node.children[0].trigger).toBe("strong-style-move");
	});

	it("drops the sibling branch a dedicated regional entry doesn't own (Yamask viewed as base)", () => {
		const node = normalizeEvolutionChain(yamaskChain);
		expect(node.children.map((c) => c.name)).toEqual(["cofagrigus"]);
	});

	it("drops the sibling branch a dedicated regional entry doesn't own (Yamask viewed as Galarian)", () => {
		const node = normalizeEvolutionChain(yamaskChain, {
			formSuffix: "galar",
			ownFormSuffix: "galar",
			rootId: 10179,
			speciesName: "yamask",
		});
		expect(node.children.map((c) => c.name)).toEqual(["runerigus"]);
		expect(node.children[0].minDamageTaken).toBe(49);
		expect(node.children[0].trigger).toBe("take-damage");
	});

	// Corsola-shaped (Gen 8): a single child whose only entry is form-
	// exclusive (base_form "corsola-galar", no unconditional fallback entry
	// at all) — base Corsola never evolves in-game; the old details[0]
	// last-resort fallback used to incorrectly show Cursola here regardless.
	const corsolaChain: RawEvolutionChainLink = {
		species: { name: "corsola", url: "https://pokeapi.co/api/v2/pokemon-species/222/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "cursola", url: "https://pokeapi.co/api/v2/pokemon-species/864/" },
				evolution_details: [
					evolutionDetail({
						min_level: 38,
						trigger: { name: "level-up", url: "" },
						base_form: { name: "corsola-galar", url: "https://pokeapi.co/api/v2/pokemon/10173/" },
					}),
				],
				evolves_to: [],
			},
		],
	};

	it("drops a child whose only entry requires a form we're not viewing, instead of falling back to it", () => {
		const node = normalizeEvolutionChain(corsolaChain);
		expect(node.children).toEqual([]);
	});

	it("keeps the child when viewing the exact form its entry requires", () => {
		const node = normalizeEvolutionChain(corsolaChain, {
			formSuffix: "galar",
			ownFormSuffix: "galar",
			rootId: 10173,
			speciesName: "corsola",
		});
		expect(node.children.map((c) => c.name)).toEqual(["cursola"]);
	});

	// Mime-Jr-shaped (Gen 8): Mime Jr. itself has no Galarian variety, so
	// neither entry has a base_form — the two entries are disambiguated only
	// by `region` (verified live: both require known_move Mimic, only the
	// Galarian one also carries region: "galar"). The ancestor (Mime Jr.)
	// can't infer its own regional-ness from this (there isn't one), but the
	// viewed child must still resolve to the correct variety.
	const mimeJrChain: RawEvolutionChainLink = {
		species: { name: "mime-jr", url: "https://pokeapi.co/api/v2/pokemon-species/439/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "mr-mime", url: "https://pokeapi.co/api/v2/pokemon-species/122/" },
				evolution_details: [
					evolutionDetail({ known_move: { name: "mimic", url: "" }, trigger: { name: "level-up", url: "" } }),
					evolutionDetail({
						known_move: { name: "mimic", url: "" },
						trigger: { name: "level-up", url: "" },
						region: { name: "galar", url: "" },
						evolved_form: { name: "mr-mime-galar", url: "https://pokeapi.co/api/v2/pokemon/10168/" },
					}),
				],
				// Only reachable from Galarian Mr. Mime (base_form-gated) —
				// verified live: Kanto Mr. Mime never evolves further.
				evolves_to: [
					{
						species: { name: "mr-rime", url: "https://pokeapi.co/api/v2/pokemon-species/866/" },
						evolution_details: [
							evolutionDetail({
								min_level: 42,
								trigger: { name: "level-up", url: "" },
								base_form: { name: "mr-mime-galar", url: "https://pokeapi.co/api/v2/pokemon/10168/" },
							}),
						],
						evolves_to: [],
					},
				],
			},
		],
	};

	it("disambiguates a region-only (no base_form) entry by its region field", () => {
		const node = normalizeEvolutionChain(mimeJrChain, {
			formSuffix: "galar",
			ownFormSuffix: "galar",
			rootId: 10168,
			speciesName: "mr-mime",
		});
		expect(node.name).toBe("mime-jr");
		expect(node.formLabel).toBeNull(); // Mime Jr. has no Galarian variety of its own
		expect(node.children[0].name).toBe("mr-mime");
		expect(node.children[0].id).toBe(10168);
		expect(node.children[0].formLabel).toBe("Galarian");
		expect(node.children[0].children[0].name).toBe("mr-rime");
		expect(node.children[0].children[0].id).toBe(866);
	});

	// A true default view (no context at all) of a Mime-Jr-shaped bucket used
	// to pick only the unconditional (Kanto) entry and silently drop the
	// region-gated one — hiding that Mime Jr. can ever reach Mr. Rime at all,
	// since the Kanto path is a dead end. Unlike Zigzagoon/Corsola/Yamask
	// (where the PARENT itself has a variety to scope the default view by),
	// Mime Jr. has no variety of its own on either entry, so there's nothing
	// to scope by — both outcomes are shown as sibling branches instead.
	it("shows every region-gated outcome as a sibling when the parent itself has no variety to scope by", () => {
		const node = normalizeEvolutionChain(mimeJrChain);
		expect(node.name).toBe("mime-jr");
		expect(node.children.map((c) => c.name)).toEqual(["mr-mime", "mr-mime"]);
		expect(node.children.map((c) => c.id)).toEqual([122, 10168]);
		expect(node.children[0].formLabel).toBeNull(); // Kanto: dead end, no further children
		expect(node.children[0].children).toEqual([]);
		expect(node.children[1].formLabel).toBe("Galarian");
		expect(node.children[1].children[0].name).toBe("mr-rime"); // reachable via Galar branch
		expect(node.children[1].children[0].id).toBe(866);
	});

	// Obstagoon-shaped (Gen 8, verified live): Obstagoon (#862) has no
	// suffixed name of its own (pokemon.name === species.name, so
	// resolveRegionalFormSuffix returns undefined for it) but is only
	// reachable via Linoone-Galar, never plain Linoone — two evolution steps
	// deep, both requiring the same "galar" base_form. Viewing Obstagoon's
	// own page passes no ownFormSuffix (it isn't a variety), only a
	// formSuffix inferred by inferAncestorFormSuffix from the raw chain.
	const zigzagoonChain: RawEvolutionChainLink = {
		species: { name: "zigzagoon", url: "https://pokeapi.co/api/v2/pokemon-species/263/" },
		evolution_details: [],
		evolves_to: [
			{
				species: { name: "linoone", url: "https://pokeapi.co/api/v2/pokemon-species/264/" },
				evolution_details: [
					evolutionDetail({ min_level: 20, trigger: { name: "level-up", url: "" } }),
					evolutionDetail({
						min_level: 20,
						trigger: { name: "level-up", url: "" },
						base_form: { name: "zigzagoon-galar", url: "https://pokeapi.co/api/v2/pokemon/10174/" },
						evolved_form: { name: "linoone-galar", url: "https://pokeapi.co/api/v2/pokemon/10175/" },
					}),
				],
				evolves_to: [
					{
						species: { name: "obstagoon", url: "https://pokeapi.co/api/v2/pokemon-species/862/" },
						evolution_details: [
							evolutionDetail({
								min_level: 35,
								time_of_day: "night",
								trigger: { name: "level-up", url: "" },
								base_form: { name: "linoone-galar", url: "https://pokeapi.co/api/v2/pokemon/10175/" },
							}),
						],
						evolves_to: [],
					},
				],
			},
		],
	};

	it("infers the ancestor suffix required to reach a non-suffixed, variant-exclusive species", () => {
		expect(inferAncestorFormSuffix(zigzagoonChain, "obstagoon")).toBe("galar");
		expect(inferAncestorFormSuffix(zigzagoonChain, "linoone")).toBeUndefined(); // reachable unconditionally
		expect(inferAncestorFormSuffix(zigzagoonChain, "nonexistent")).toBeUndefined();
	});

	it("walks the Galar branch to reach Obstagoon even though Obstagoon itself carries no suffix", () => {
		const pathSuffix = inferAncestorFormSuffix(zigzagoonChain, "obstagoon");
		const node = normalizeEvolutionChain(zigzagoonChain, {
			formSuffix: pathSuffix!,
			rootId: 862,
			speciesName: "obstagoon",
		});
		expect(node.name).toBe("zigzagoon");
		expect(node.id).toBe(10174); // Zigzagoon-Galar, not plain Zigzagoon (263)
		expect(node.formLabel).toBe("Galarian");
		expect(node.children[0].name).toBe("linoone");
		expect(node.children[0].id).toBe(10175); // Linoone-Galar, not plain Linoone (264)
		expect(node.children[0].formLabel).toBe("Galarian");
		expect(node.children[0].children[0].name).toBe("obstagoon");
		expect(node.children[0].children[0].id).toBe(862);
		expect(node.children[0].children[0].formLabel).toBeNull(); // Obstagoon isn't itself a variety
	});

	describe("normalizeEvolutionChainForViewed", () => {
		it("scopes the chain to a regional-variant row's own suffix (Alolan Meowth)", () => {
			const node = normalizeEvolutionChainForViewed(meowthChain, {
				id: 10107,
				pokemonName: "meowth-alola",
				speciesName: "meowth",
			});
			expect(node.id).toBe(10107);
			expect(node.children[0].minHappiness).toBe(160);
			expect(node.children[0].id).toBe(10108);
		});

		it("infers the gating ancestor's suffix for a non-suffixed, variant-exclusive species (Obstagoon)", () => {
			const node = normalizeEvolutionChainForViewed(zigzagoonChain, {
				id: 862,
				pokemonName: "obstagoon",
				speciesName: "obstagoon",
			});
			expect(node.id).toBe(10174);
			expect(node.children[0].id).toBe(10175);
			expect(node.children[0].children[0].name).toBe("obstagoon");
			expect(node.children[0].children[0].id).toBe(862);
		});

		// Live Rattata chain (evolution-chain/7): the renamed fields link to
		// /pokemon-form/ ids, and pokemon 10193/10194 are Calyrex's riders.
		const rattataChain: RawEvolutionChainLink = {
			species: { name: "rattata", url: "https://pokeapi.co/api/v2/pokemon-species/19/" },
			evolution_details: [],
			evolves_to: [
				{
					species: { name: "raticate", url: "https://pokeapi.co/api/v2/pokemon-species/20/" },
					evolution_details: [
						evolutionDetail({ min_level: 20, trigger: { name: "level-up", url: "" } }),
						evolutionDetail({
							min_level: 20,
							time_of_day: "night",
							trigger: { name: "level-up", url: "" },
							base_form: { name: "rattata-alola", url: "https://pokeapi.co/api/v2/pokemon-form/10193/" },
							evolved_form: { name: "raticate-alola", url: "https://pokeapi.co/api/v2/pokemon-form/10194/" },
						}),
					],
					evolves_to: [],
				},
			],
		};
		const varieties: Record<number, SpeciesVariety[]> = {
			19: [{ name: "rattata", id: 19 }, { name: "rattata-alola", id: 10091 }],
			20: [{ name: "raticate", id: 20 }, { name: "raticate-alola", id: 10092 }],
		};
		const idOf = (dexNumber: number) => Promise.resolve(varieties[dexNumber] ?? []);

		it("never reads a pokemon id off a /pokemon-form/ URL (Alolan Raticate's ancestor)", async () => {
			const node = normalizeEvolutionChainForViewed(rattataChain, {
				id: 10092,
				pokemonName: "raticate-alola",
				speciesName: "raticate",
			});
			expect(node.id).toBe(19);
			expect(node.varietyName).toBe("rattata-alola");
			expect(node.formLabel).toBe("Alolan");

			const resolved = await resolveEvolutionVarietyIds(node, idOf);
			expect(resolved.id).toBe(10091);
			expect(resolved.varietyName).toBeUndefined();
			expect(resolved.children[0].id).toBe(10092);
		});

		it("resolves an evolved form linked by /pokemon-form/ (Alolan Rattata's child)", async () => {
			const node = normalizeEvolutionChainForViewed(rattataChain, {
				id: 10091,
				pokemonName: "rattata-alola",
				speciesName: "rattata",
			});
			expect(node.children[0].varietyName).toBe("raticate-alola");
			const resolved = await resolveEvolutionVarietyIds(node, idOf);
			expect(collectChainIds(resolved)).toEqual([10091, 10092]);
		});

		it("keeps the species' default id when the variety lookup fails", async () => {
			const node = normalizeEvolutionChainForViewed(rattataChain, {
				id: 10092,
				pokemonName: "raticate-alola",
				speciesName: "raticate",
			});
			const resolved = await resolveEvolutionVarietyIds(node, () => Promise.reject(new Error("offline")));
			expect(resolved.id).toBe(19);
		});

		it("gives a base-species row the default no-context view", () => {
			const viewed = { id: 52, pokemonName: "meowth", speciesName: "meowth" };
			expect(normalizeEvolutionChainForViewed(meowthChain, viewed)).toEqual(normalizeEvolutionChain(meowthChain));
		});

		it("gives an unconditionally reachable species the default view (Linoone)", () => {
			const viewed = { id: 264, pokemonName: "linoone", speciesName: "linoone" };
			expect(normalizeEvolutionChainForViewed(zigzagoonChain, viewed)).toEqual(
				normalizeEvolutionChain(zigzagoonChain),
			);
		});
	});
});

describe("collectChainIds", () => {
	it("flattens a linear chain into id order root-first", () => {
		const node = normalizeEvolutionChain(chain.chain);
		expect(collectChainIds(node)).toEqual([node.id, node.children[0].id, node.children[0].children[0].id]);
	});

	it("walks every branch of a forked chain (e.g. Eevee-shaped)", () => {
		const forked = {
			id: 1,
			dexNumber: 1,
			formLabel: null,
			name: "root",
			minLevel: null,
			trigger: null,
			item: null,
			minHappiness: null,
			timeOfDay: null,
			heldItem: null,
			minBeauty: null,
			relativePhysicalStats: null,
			location: null,
			knownMove: null,
			partySpecies: null,
			gender: null,
			tradeSpecies: null,
			needsOverworldRain: false,
			turnUpsideDown: false,
			region: null,
			minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null,
			children: [
				{ id: 2, dexNumber: 2, formLabel: null, name: "branch-a", minLevel: null, trigger: null, item: null, minHappiness: null, timeOfDay: null, heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null, tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null, children: [] },
				{ id: 3, dexNumber: 3, formLabel: null, name: "branch-b", minLevel: null, trigger: null, item: null, minHappiness: null, timeOfDay: null, heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null, tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null, children: [] },
			],
		};
		expect(collectChainIds(forked)).toEqual([1, 2, 3]);
	});
});

describe("nextEvolutionLevels", () => {
	it("returns the level of the id's own next evolution, not the root's", () => {
		const node = normalizeEvolutionChain(chain.chain);
		// bulbasaur (root) -> ivysaur (Lv.16) -> venusaur (Lv.32)
		expect(nextEvolutionLevels(node, node.id)).toEqual([16]);
		expect(nextEvolutionLevels(node, node.children[0].id)).toEqual([32]);
	});

	it("returns empty for a final-stage member", () => {
		const node = normalizeEvolutionChain(chain.chain);
		expect(nextEvolutionLevels(node, node.children[0].children[0].id)).toEqual([]);
	});

	it("returns empty for an id not in the chain", () => {
		const node = normalizeEvolutionChain(chain.chain);
		expect(nextEvolutionLevels(node, 999)).toEqual([]);
	});

	it("returns empty when the next evolution has no level threshold (item/trade)", () => {
		const itemEvolution = {
			id: 1,
			dexNumber: 1,
			formLabel: null,
			name: "root",
			minLevel: null,
			trigger: null,
			item: null,
			minHappiness: null,
			timeOfDay: null,
			heldItem: null,
			minBeauty: null,
			relativePhysicalStats: null,
			location: null,
			knownMove: null,
			partySpecies: null,
			gender: null,
			tradeSpecies: null,
			needsOverworldRain: false,
			turnUpsideDown: false,
			region: null,
			minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null,
			children: [{ id: 2, dexNumber: 2, formLabel: null, name: "evolved", minLevel: null, trigger: "trade", item: null, minHappiness: null, timeOfDay: null, heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null, tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null, children: [] }],
		};
		expect(nextEvolutionLevels(itemEvolution, 1)).toEqual([]);
	});

	it("dedupes and sorts levels across multiple branches (e.g. Tyrogue-shaped)", () => {
		const forked = {
			id: 1,
			dexNumber: 1,
			formLabel: null,
			name: "root",
			minLevel: null,
			trigger: null,
			item: null,
			minHappiness: null,
			timeOfDay: null,
			heldItem: null,
			minBeauty: null,
			relativePhysicalStats: null,
			location: null,
			knownMove: null,
			partySpecies: null,
			gender: null,
			tradeSpecies: null,
			needsOverworldRain: false,
			turnUpsideDown: false,
			region: null,
			minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null,
			children: [
				{ id: 2, dexNumber: 2, formLabel: null, name: "branch-a", minLevel: 20, trigger: "level-up", item: null, minHappiness: null, timeOfDay: null, heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null, tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null, children: [] },
				{ id: 3, dexNumber: 3, formLabel: null, name: "branch-b", minLevel: 10, trigger: "level-up", item: null, minHappiness: null, timeOfDay: null, heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null, tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null, children: [] },
				{ id: 4, dexNumber: 4, formLabel: null, name: "branch-c", minLevel: 20, trigger: "level-up", item: null, minHappiness: null, timeOfDay: null, heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null, tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null, children: [] },
			],
		};
		expect(nextEvolutionLevels(forked, 1)).toEqual([10, 20]);
	});
});

describe("describeEvolutionRequirement", () => {
	function node(overrides: Partial<EvolutionNode>): EvolutionNode {
		return {
			id: 2,
			dexNumber: 2,
			formLabel: null,
			name: "evolved",
			minLevel: null,
			trigger: null,
			item: null,
			minHappiness: null,
			timeOfDay: null,
			heldItem: null,
			minBeauty: null,
			relativePhysicalStats: null,
			location: null,
			knownMove: null,
			partySpecies: null,
			gender: null,
			tradeSpecies: null,
			needsOverworldRain: false,
			turnUpsideDown: false,
			region: null,
			minDamageTaken: null, usedMove: null, minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false, allowedNatures: [], chancePercent: null,
			children: [],
			...overrides,
		};
	}

	it("labels a level-up evolution", () => {
		expect(describeEvolutionRequirement(node({ minLevel: 16, trigger: "level-up" }))).toBe("Lv. 16");
	});

	it("labels an item evolution", () => {
		expect(describeEvolutionRequirement(node({ item: "thunder-stone", trigger: "use-item" }))).toBe(
			"thunder stone",
		);
	});

	it("labels a friendship evolution", () => {
		expect(describeEvolutionRequirement(node({ minHappiness: 220, trigger: "level-up" }))).toBe("Friendship");
	});

	it("labels a beauty evolution", () => {
		expect(describeEvolutionRequirement(node({ minBeauty: 170, trigger: "level-up" }))).toBe("Beauty");
	});

	it("labels a known-move evolution", () => {
		expect(describeEvolutionRequirement(node({ knownMove: "mimic", trigger: "level-up" }))).toBe("Knows mimic");
	});

	it("labels a party-species evolution", () => {
		expect(describeEvolutionRequirement(node({ partySpecies: "remoraid", trigger: "level-up" }))).toBe(
			"remoraid in party",
		);
	});

	it("labels a location evolution", () => {
		expect(describeEvolutionRequirement(node({ location: "mount-coronet", trigger: "level-up" }))).toBe(
			"mount coronet",
		);
	});

	it("labels a non-level-up trigger with no other requirement (e.g. shed)", () => {
		expect(describeEvolutionRequirement(node({ trigger: "shed" }))).toBe("shed");
	});

	it("returns an empty string for a plain level-up with no threshold (root node)", () => {
		expect(describeEvolutionRequirement(node({ trigger: "level-up" }))).toBe("");
	});

	it("appends a relative-physical-stats suffix to a base label", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 20, trigger: "level-up", relativePhysicalStats: 1 })),
		).toBe("Lv. 20 (Atk > Def)");
		expect(
			describeEvolutionRequirement(node({ minLevel: 20, trigger: "level-up", relativePhysicalStats: -1 })),
		).toBe("Lv. 20 (Def > Atk)");
		expect(
			describeEvolutionRequirement(node({ minLevel: 20, trigger: "level-up", relativePhysicalStats: 0 })),
		).toBe("Lv. 20 (Atk = Def)");
	});

	it("overrides an already-matched base label when trigger is trade with a held item", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 1, trigger: "trade", heldItem: "metal-coat" })),
		).toBe("Trade (metal coat)");
	});

	it("labels a trade-for-species evolution (e.g. Karrablast <-> Shelmet)", () => {
		expect(
			describeEvolutionRequirement(node({ trigger: "trade", tradeSpecies: "shelmet" })),
		).toBe("Trade (for shelmet)");
	});

	it("appends a rain suffix to a base label (e.g. Sliggoo -> Goodra)", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 50, trigger: "level-up", needsOverworldRain: true })),
		).toBe("Lv. 50 (Rain)");
	});

	it("appends an upside-down suffix to a base label (e.g. Inkay -> Malamar)", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", turnUpsideDown: true })),
		).toBe("Lv. 30 (Upside-down)");
	});

	it("appends a gender suffix to a base label", () => {
		expect(describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", gender: 1 }))).toBe(
			"Lv. 30 (Female)",
		);
		expect(describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", gender: 2 }))).toBe(
			"Lv. 30 (Male)",
		);
	});

	it("appends a time-of-day suffix to a base label, last in the chain", () => {
		expect(
			describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", timeOfDay: "day" })),
		).toBe("Lv. 30 (Day)");
		expect(
			describeEvolutionRequirement(node({ minLevel: 30, trigger: "level-up", timeOfDay: "night" })),
		).toBe("Lv. 30 (Night)");
	});

	it("returns a bare time-of-day label when no base label matched", () => {
		expect(describeEvolutionRequirement(node({ trigger: "level-up", timeOfDay: "day" }))).toBe("Day");
	});

	it("labels a take-damage evolution with its threshold (e.g. Runerigus)", () => {
		expect(
			describeEvolutionRequirement(node({ minDamageTaken: 49, usedMove: null, minMoveCount: null, trigger: "take-damage" })),
		).toBe("Take 49+ dmg");
	});

	it("labels a use-move evolution with the move and count (e.g. Hisuian Qwilfish -> Overqwil)", () => {
		expect(
			describeEvolutionRequirement(
				node({ usedMove: "barb-barrage", minMoveCount: 20, trigger: "strong-style-move" }),
			),
		).toBe("barb barrage x20");
	});

	it("appends a region suffix to a base label (e.g. Mime Jr. -> Galarian Mr. Mime)", () => {
		expect(
			describeEvolutionRequirement(node({ knownMove: "mimic", trigger: "level-up", region: "galar" })),
		).toBe("Knows mimic (in Galar)");
	});

	it("returns a bare region label when no base label matched", () => {
		expect(describeEvolutionRequirement(node({ trigger: "level-up", region: "galar" }))).toBe("In Galar");
	});
});

describe("toTableRow", () => {
	it("produces a lightweight row with abilities for filtering and species-level fields", () => {
		const row = toTableRow(pokemon, species, null);
		expect(row.id).toBe(1);
		expect(row.dexNumber).toBe(1);
		expect(row.formLabel).toBeNull();
		expect(row.generationId).toBe(1);
		expect(row.name).toBe("bulbasaur");
		expect(row.typesAllGens).toEqual({ current: ["grass", "poison"], past: [] });
		expect(row.abilitiesAllGens.current).toEqual([
			{ slot: 1, name: "overgrow", isHidden: false },
			{ slot: 3, name: "chlorophyll", isHidden: true },
		]);
		expect(row.height).toBe(7);
		expect(row.weight).toBe(69);
		expect(row.catchRate).toBe(45);
		expect(row.hatchCounter).toBe(20);
		expect(row.evYieldAllGens.current).toEqual({ hp: 0, attack: 0, defense: 0, specialAttack: 1, specialDefense: 0, speed: 0 });
		expect(row.heldItemsAllGens).toEqual([]);
		expect(row.isBaby).toBe(false);
		expect(row.canMegaEvolve).toBe(false);
		expect(row.canGigantamax).toBe(false);
		// The id at the end of species.evolution_chain.url (the fixture's is 1).
		expect(row.evolutionChainId).toBe(1);
	});

	it("leaves evolutionChainId null when the species' chain URL has no id", () => {
		const row = toTableRow(pokemon, { ...species, evolution_chain: { url: "" } }, null);
		expect(row.evolutionChainId).toBeNull();
	});

	it("falls back to an empty list for a pokemon name absent from the static encounter table", () => {
		// ENCOUNTER_LOCATIONS is keyed by pokemon.name, generated live (see
		// scripts/generate-encounters.ts) — a name it was never generated for
		// (v1 scope: regional forms, or simply a typo) must render as "not
		// found in the wild", not crash on an undefined lookup.
		const row = toTableRow({ ...pokemon, name: "not-a-real-species-name" }, species, null);
		expect(row.encounterLocationsAllGens).toEqual([]);
	});

	it("reads isBaby straight off species.is_baby", () => {
		const babySpecies: RawSpecies = { ...species, is_baby: true };
		expect(toTableRow(pokemon, babySpecies, null).isBaby).toBe(true);
	});

	it("derives canMegaEvolve/canGigantamax from species.varieties", () => {
		// "venusaur", not the bulbasaur fixture's own name: a Mega variety is
		// matched against the viewed pokemon's own name (deriveMegaForms).
		const megaGmaxSpecies: RawSpecies = {
			...species,
			name: "venusaur",
			varieties: [
				{ is_default: true, pokemon: { name: "venusaur", url: "" } },
				{ is_default: false, pokemon: { name: "venusaur-mega", url: "" } },
				{ is_default: false, pokemon: { name: "venusaur-gmax", url: "" } },
			],
		};
		const megaGmaxPokemon: StoredPokemon = { ...pokemon, name: "venusaur" };
		const row = toTableRow(megaGmaxPokemon, megaGmaxSpecies, null);
		expect(row.canMegaEvolve).toBe(true);
		expect(row.canGigantamax).toBe(true);
	});

	it("dedupes level-up move names across version groups", () => {
		const row = toTableRow(pokemon, species, null);
		expect(row.levelUpMoveNames).toEqual(["tackle", "vine-whip"]);
	});

	it("derives dexNumber/formLabel/generationId/name from the base species for a regional-form pokemon", () => {
		const alolanRattataSpecies = {
			...species,
			id: 19,
			dexNumber: 19,
			formLabel: null,
			name: "rattata",
			varieties: [
				{ is_default: true, pokemon: { name: "rattata", url: "" } },
				{ is_default: false, pokemon: { name: "rattata-alola", url: "" } },
			],
		} as unknown as RawSpecies;
		const alolanRattataPokemon = { ...pokemon, id: 10091, name: "rattata-alola" };
		const row = toTableRow(alolanRattataPokemon, alolanRattataSpecies, null);
		expect(row.id).toBe(10091);
		expect(row.dexNumber).toBe(19);
		expect(row.formLabel).toBe("Alolan");
		expect(row.generationId).toBe(7);
		expect(row.name).toBe("rattata");
	});
});

describe("toEntry", () => {
	const noImages = { sprite: null, artwork: null, shiny: null, shinyArtwork: null };

	it("merges pokemon, species, and evolution chain into one record", () => {
		const node = normalizeEvolutionChain(chain.chain);
		const entry = toEntry(pokemon, species, node, noImages);
		expect(entry.eggGroups).toEqual(["monster", "plant"]);
		expect(entry.hatchCounter).toBe(20);
		expect(entry.catchRate).toBe(45);
		expect(entry.evolutionChain?.children[0].name).toBe("ivysaur");
		expect(entry.moves.some((m) => m.name === "vine-whip")).toBe(true);
		// From the static EVOLUTION_STAGES lookup (species.id 1 = bulbasaur),
		// not derived from the `node` passed in above.
		expect(entry.evolutionStages).toBe(2);
		// Bulbasaur is the FIRST of its 3 stages, not the last — unlike
		// evolutionStages (a whole-family value), isFinalStage is per-species.
		expect(entry.isFinalStage).toBe(false);
	});

	it("carries a single-stat EV yield (Bulbasaur: 1 Sp. Atk)", () => {
		const entry = scopeToActiveGen(toEntry(pokemon, species, null, noImages), 9);
		expect(entry.evYield).toEqual([{ stat: "specialAttack", amount: 1 }]);
	});

	it("carries a three-stat EV yield in stat order (Infernape: 1 Atk, 1 Sp. Atk, 1 Speed)", () => {
		// Infernape's real effort values, on the Bulbasaur fixture's stat list.
		const effort: Record<string, number> = { attack: 1, "special-attack": 1, speed: 1 };
		const infernape: StoredPokemon = {
			...pokemon,
			stats: pokemon.stats.map((s) => ({ ...s, effort: effort[s.stat.name] ?? 0 })),
		};
		const entry = scopeToActiveGen(toEntry(infernape, species, null, noImages), 9);
		expect(entry.evYield).toEqual([
			{ stat: "attack", amount: 1 },
			{ stat: "specialAttack", amount: 1 },
			{ stat: "speed", amount: 1 },
		]);
	});
});

describe("evolutionFamilyDepth", () => {
	// Operates on the RAW chain link (RawEvolutionChainLink), not a
	// normalized EvolutionNode — see the function's own comment for why.
	it("returns 0 for a species that never evolves", () => {
		const solo = chain.chain.evolves_to[0].evolves_to[0]; // venusaur, final stage
		expect(evolutionFamilyDepth(solo)).toBe(0);
	});

	it("returns the longest path in edges, not the species count", () => {
		// bulbasaur -> ivysaur -> venusaur: 2 evolution events.
		expect(evolutionFamilyDepth(chain.chain)).toBe(2);
	});

	it("ignores branching width — depth comes from the deepest branch, not the branch count", () => {
		const forked: RawEvolutionChainLink = {
			...chain.chain,
			// Give bulbasaur (the root) 3 same-depth children instead of 1 —
			// depth should still read 2 (bulbasaur -> child -> venusaur's own
			// child), not 4 just because there are more branches at the same
			// level.
			evolves_to: [chain.chain.evolves_to[0], chain.chain.evolves_to[0], chain.chain.evolves_to[0]],
		};
		expect(evolutionFamilyDepth(forked)).toBe(2);
	});

	it("counts a branch gated entirely on a specific regional form, unlike buildEvolutionNode's default view", () => {
		// Farfetch'd-shaped: the only evolves_to child requires a base_form the
		// default (no-context) EvolutionNode view would drop entirely (see
		// buildEvolutionNode's own comment on dropping form-exclusive
		// branches) — evolutionFamilyDepth must still count it, since it reads
		// evolves_to directly rather than going through that view-selection
		// logic at all.
		const gatedOnly: RawEvolutionChainLink = {
			species: { name: "farfetchd", url: "" },
			evolution_details: [],
			evolves_to: [
				{
					species: { name: "sirfetchd", url: "" },
					evolution_details: [
						{
							min_level: null, trigger: { name: "three-critical-hits", url: "" }, item: null,
							min_happiness: null, time_of_day: "", held_item: null, min_beauty: null,
							relative_physical_stats: null, location: null, known_move: null, party_species: null,
							gender: null, trade_species: null, needs_overworld_rain: false, turn_upside_down: false,
							base_form: { name: "farfetchd-galar", url: "" }, evolved_form: null, region: null,
							min_damage_taken: null, used_move: null, min_move_count: null, min_steps: null,
							needs_multiplayer: false,
						},
					],
					evolves_to: [],
				},
			],
		};
		expect(evolutionFamilyDepth(gatedOnly)).toBe(1);
	});
});

describe("normalizeMoveDetail", () => {
	it("flattens the raw move response to type/category/power/accuracy/pp", () => {
		const raw: RawMove = {
			name: "flamethrower",
			power: 90,
			accuracy: 100,
			pp: 15,
			type: { name: "fire", url: "" },
			damage_class: { name: "special", url: "" },
			past_values: [],
			flavor_text_entries: [],
		};
		expect(normalizeMoveDetail(raw)).toEqual({
			type: "fire",
			category: "special",
			power: 90,
			accuracy: 100,
			pp: 15,
			description: null,
			pastValues: [],
		});
	});

	it("passes through null power/accuracy for status moves", () => {
		const raw: RawMove = {
			name: "swords-dance",
			power: null,
			accuracy: null,
			pp: 20,
			type: { name: "normal", url: "" },
			damage_class: { name: "status", url: "" },
			past_values: [],
			flavor_text_entries: [],
		};
		expect(normalizeMoveDetail(raw)).toEqual({
			type: "normal",
			category: "status",
			power: null,
			accuracy: null,
			pp: 20,
			description: null,
			pastValues: [],
		});
	});

	it("picks the English FireRed/LeafGreen flavor text, ignoring other languages/version groups", () => {
		const raw: RawMove = {
			name: "tackle",
			power: 40,
			accuracy: 100,
			pp: 35,
			type: { name: "normal", url: "" },
			damage_class: { name: "physical", url: "" },
			past_values: [],
			flavor_text_entries: [
				{ flavor_text: "Attaque physique.", language: { name: "fr", url: "" }, version_group: { name: "firered-leafgreen", url: "" } },
				{ flavor_text: "A physical attack\nin Emerald.", language: { name: "en", url: "" }, version_group: { name: "emerald", url: "" } },
				{ flavor_text: "A physical attack\nin FRLG.", language: { name: "en", url: "" }, version_group: { name: "firered-leafgreen", url: "" } },
			],
		};
		expect(normalizeMoveDetail(raw).description).toBe("A physical attack in FRLG.");
	});

	it("falls through to the next known version group when there's no FRLG entry (e.g. a Gen 4+ signature move)", () => {
		const raw: RawMove = {
			name: "tackle",
			power: 40,
			accuracy: 100,
			pp: 35,
			type: { name: "normal", url: "" },
			damage_class: { name: "physical", url: "" },
			past_values: [],
			flavor_text_entries: [
				{ flavor_text: "A physical attack in Emerald.", language: { name: "en", url: "" }, version_group: { name: "emerald", url: "" } },
			],
		};
		expect(normalizeMoveDetail(raw).description).toBe("A physical attack in Emerald.");
	});

	it("falls back to null when no English entry exists in any known version group", () => {
		const raw: RawMove = {
			name: "tackle",
			power: 40,
			accuracy: 100,
			pp: 35,
			type: { name: "normal", url: "" },
			damage_class: { name: "physical", url: "" },
			past_values: [],
			flavor_text_entries: [
				{ flavor_text: "Attaque physique.", language: { name: "fr", url: "" }, version_group: { name: "firered-leafgreen", url: "" } },
				{ flavor_text: "A physical attack.", language: { name: "en", url: "" }, version_group: { name: "brilliant-diamond-shining-pearl", url: "" } },
			],
		};
		expect(normalizeMoveDetail(raw).description).toBeNull();
	});

	// PokeAPI's own shape: a field that did not change is null, and the entry
	// is dated to the game the change took effect in. Charm's X/Y entry is
	// real; the Sun/Moon one is made up to carry the numbers.
	it("keeps each past entry's type, power, accuracy and PP under its version group", () => {
		const raw: RawMove = {
			name: "charm",
			power: null,
			accuracy: 100,
			pp: 20,
			type: { name: "fairy", url: "" },
			damage_class: { name: "status", url: "" },
			past_values: [
				{ type: { name: "normal", url: "" }, power: null, accuracy: null, pp: null, version_group: { name: "x-y", url: "" } },
				{ type: null, power: 35, accuracy: 95, pp: 15, version_group: { name: "sun-moon", url: "" } },
			],
			flavor_text_entries: [],
		};
		expect(normalizeMoveDetail(raw).pastValues).toEqual([
			{ versionGroup: "x-y", type: "normal", power: null, accuracy: null, pp: null },
			{ versionGroup: "sun-moon", type: null, power: 35, accuracy: 95, pp: 15 },
		]);
	});

	it("reads a power or accuracy of 0 as none, current and past", () => {
		const raw: RawMove = {
			name: "me-first",
			power: 0,
			accuracy: 0,
			pp: 20,
			type: { name: "normal", url: "" },
			damage_class: { name: "status", url: "" },
			past_values: [
				{ type: null, power: 0, accuracy: 0, pp: null, version_group: { name: "black-white", url: "" } },
			],
			flavor_text_entries: [],
		};
		const detail = normalizeMoveDetail(raw);
		expect([detail.power, detail.accuracy]).toEqual([null, null]);
		expect([detail.pastValues[0].power, detail.pastValues[0].accuracy]).toEqual([null, null]);
	});
});

describe("deriveMegaForms", () => {
	function speciesWithVarieties(name: string, varietyNames: string[]): RawSpecies {
		return {
			name,
			varieties: [
				{ is_default: true, pokemon: { name, url: "" } },
				...varietyNames.map((n) => ({ is_default: false, pokemon: { name: n, url: "" } })),
			],
		} as unknown as RawSpecies;
	}
	function pokemonNamed(name: string): RawPokemon {
		return { name } as unknown as RawPokemon;
	}

	it("returns empty for a species with no Mega variety", () => {
		expect(deriveMegaForms(pokemonNamed("bulbasaur"), speciesWithVarieties("bulbasaur", []))).toEqual([]);
	});

	it("labels a single Mega variety as just 'Mega'", () => {
		const species = speciesWithVarieties("gengar", ["gengar-mega", "gengar-gmax"]);
		expect(deriveMegaForms(pokemonNamed("gengar"), species)).toEqual([{ key: "gengar-mega", label: "Mega" }]);
	});

	it("labels an X/Y-split Mega pair and excludes Gigantamax", () => {
		const species = speciesWithVarieties("charizard", ["charizard-mega-x", "charizard-mega-y", "charizard-gmax"]);
		expect(deriveMegaForms(pokemonNamed("charizard"), species)).toEqual([
			{ key: "charizard-mega-x", label: "Mega X" },
			{ key: "charizard-mega-y", label: "Mega Y" },
		]);
	});

	// Legends: Z-A's Megas (2025-26): once on PokeAPI ahead of the games and
	// filtered out as non-canon, now shipped (is_mega on every one, verified
	// live 2026-11-21). Z is the third letter Z-A added (Absol, Garchomp,
	// Lucario).
	it("offers Legends: Z-A's Megas, labelling X/Y and Z", () => {
		const raichu = speciesWithVarieties("raichu", ["raichu-alola", "raichu-mega-x", "raichu-mega-y"]);
		expect(deriveMegaForms(pokemonNamed("raichu"), raichu)).toEqual([
			{ key: "raichu-mega-x", label: "Mega X" },
			{ key: "raichu-mega-y", label: "Mega Y" },
		]);
		const absol = speciesWithVarieties("absol", ["absol-mega", "absol-mega-z"]);
		expect(deriveMegaForms(pokemonNamed("absol"), absol)).toEqual([
			{ key: "absol-mega", label: "Mega" },
			{ key: "absol-mega-z", label: "Mega Z" },
		]);
	});

	// Meowstic-shaped: the species' default variety is not named after the
	// species ("meowstic-male"), and each variety has its own Mega. A row
	// offers only its own, as Toxtricity's Gigantamax forms do.
	it("matches a Mega to the viewed variety when the default is not named after the species", () => {
		const meowstic = {
			name: "meowstic",
			varieties: ["meowstic-male", "meowstic-female", "meowstic-male-mega", "meowstic-female-mega"].map((n, i) => ({
				is_default: i === 0,
				pokemon: { name: n, url: "" },
			})),
		} as unknown as RawSpecies;
		expect(deriveMegaForms(pokemonNamed("meowstic-male"), meowstic)).toEqual([{ key: "meowstic-male-mega", label: "Mega" }]);
	});

	it("ignores a variety that only starts like a Mega name", () => {
		const species = speciesWithVarieties("gengar", ["gengar-megaphone", "gengar-mega-q"]);
		expect(deriveMegaForms(pokemonNamed("gengar"), species)).toEqual([]);
	});

	// Slowbro-shaped (real bug, caught live): Slowbro and Galarian Slowbro
	// share one `species` record, but only Kantonian Slowbro can actually
	// Mega Evolve in-game — viewing the regional-form row must not inherit
	// the base row's Mega Evolution just because they share `species`.
	it("returns empty when the viewed variety isn't the species' own default/base one", () => {
		const species = speciesWithVarieties("slowbro", ["slowbro-mega", "slowbro-galar"]);
		expect(deriveMegaForms(pokemonNamed("slowbro-galar"), species)).toEqual([]);
	});
});

describe("deriveGigantamaxForms", () => {
	function speciesWithVarieties(name: string, varietyNames: string[]): RawSpecies {
		return {
			name,
			varieties: [
				{ is_default: true, pokemon: { name, url: "" } },
				...varietyNames.map((n) => ({ is_default: false, pokemon: { name: n, url: "" } })),
			],
		} as unknown as RawSpecies;
	}
	function pokemonNamed(name: string): RawPokemon {
		return { name } as unknown as RawPokemon;
	}

	it("returns empty for a species with no Gigantamax variety", () => {
		expect(deriveGigantamaxForms(pokemonNamed("bulbasaur"), speciesWithVarieties("bulbasaur", []))).toEqual([]);
	});

	it("labels a species' own Gigantamax variety and excludes Mega", () => {
		expect(
			deriveGigantamaxForms(
				pokemonNamed("gengar"),
				speciesWithVarieties("gengar", ["gengar-mega", "gengar-gmax"]),
			),
		).toEqual([{ key: "gengar-gmax", label: "Gigantamax" }]);
	});

	// Toxtricity-shaped: the Gigantamax variety name is prefixed by the
	// VIEWED variety's own name ("toxtricity-amped-gmax"), not the bare
	// species name ("toxtricity-gmax", which doesn't exist) — verified live.
	// Only the variety actually being viewed should ever match.
	it("matches against the viewed variety's own name, not the bare species name", () => {
		const species = speciesWithVarieties("toxtricity", [
			"toxtricity-low-key",
			"toxtricity-amped-gmax",
			"toxtricity-low-key-gmax",
		]);
		expect(deriveGigantamaxForms(pokemonNamed("toxtricity-amped"), species)).toEqual([
			{ key: "toxtricity-amped-gmax", label: "Gigantamax" },
		]);
		expect(deriveGigantamaxForms(pokemonNamed("toxtricity-low-key"), species)).toEqual([
			{ key: "toxtricity-low-key-gmax", label: "Gigantamax" },
		]);
	});
});

describe("deriveRegionalForms", () => {
	function speciesWithVarieties(id: number, name: string, varietyNames: string[]): RawSpecies {
		return {
			id,
			name,
			varieties: [
				{ is_default: true, pokemon: { name, url: "" } },
				...varietyNames.map((n, i) => ({ is_default: false, pokemon: { name: n, url: `https://pokeapi.co/api/v2/pokemon/${10091 + i}/` } })),
			],
		} as unknown as RawSpecies;
	}

	it("returns empty for a species with no regional form", () => {
		expect(deriveRegionalForms(speciesWithVarieties(1, "bulbasaur", []))).toEqual([]);
	});

	// Its own generation, not its base's dex range: Alolan Rattata is #19
	// (Gen 1's range) and generation 7.
	it("gives an Alolan variety its base id and its own generation", () => {
		expect(deriveRegionalForms(speciesWithVarieties(19, "rattata", ["rattata-alola"]))).toEqual([
			{ key: "rattata-alola", id: 10091, baseId: 19, generationId: 7 },
		]);
	});

	// The id is the form's one cache key (pokemon/{id}.json), so a variety
	// whose URL carries none can't be loaded and is left out.
	it("skips a variety whose URL has no pokemon id", () => {
		const species = speciesWithVarieties(19, "rattata", ["rattata-alola"]);
		species.varieties[1].pokemon.url = "";
		expect(deriveRegionalForms(species)).toEqual([]);
	});

	// "raticate-totem-alola" ends with "-alola" but its real suffix (the
	// part after "raticate-") is "totem-alola", not "alola" — an
	// endsWith-based filter would wrongly include this SM trial-battle-only,
	// unplayable variant.
	it("excludes a Totem variant despite it ending in the same suffix string", () => {
		expect(deriveRegionalForms(speciesWithVarieties(20, "raticate", ["raticate-alola", "raticate-totem-alola"]))).toEqual([
			{ key: "raticate-alola", id: 10091, baseId: 20, generationId: 7 },
		]);
	});
});

describe("resolveRegionalFormSuffix", () => {
	function pokemonNamed(name: string): RawPokemon {
		return { name } as unknown as RawPokemon;
	}
	function speciesNamed(name: string): RawSpecies {
		return { name } as unknown as RawSpecies;
	}

	it("returns undefined for a species' own default variety", () => {
		expect(resolveRegionalFormSuffix(pokemonNamed("rattata"), speciesNamed("rattata"))).toBeUndefined();
	});

	it("returns the suffix for a known regional variety", () => {
		expect(resolveRegionalFormSuffix(pokemonNamed("rattata-alola"), speciesNamed("rattata"))).toBe("alola");
	});

	it("returns undefined for a Mega variety (not a regional form)", () => {
		expect(resolveRegionalFormSuffix(pokemonNamed("charizard-mega-x"), speciesNamed("charizard"))).toBeUndefined();
	});
});

// Builds a RawEvolutionChainLink by species name. `gate` is the base_form a
// detail entry requires, `evolved` the variety it produces (both PokeAPI's
// old field names — see canonicalizeEvolutionChain for the renamed pair).
function link(
	name: string,
	details: { gate?: string; evolved?: string }[] = [],
	evolvesTo: RawEvolutionChainLink[] = [],
): RawEvolutionChainLink {
	return {
		species: { name, url: "" },
		evolution_details: details.map((d) => ({
			min_level: null, trigger: { name: "level-up", url: "" }, item: null,
			min_happiness: null, time_of_day: "", held_item: null, min_beauty: null,
			relative_physical_stats: null, location: null, known_move: null, party_species: null,
			gender: null, trade_species: null, needs_overworld_rain: false, turn_upside_down: false,
			base_form: d.gate ? { name: d.gate, url: "" } : null,
			evolved_form: d.evolved ? { name: d.evolved, url: "" } : null,
			region: null, min_damage_taken: null, used_move: null, min_move_count: null, min_steps: null,
			needs_multiplayer: false,
		})),
		evolves_to: evolvesTo,
	};
}

describe("evolutionReachByForm", () => {
	const byVariety = (root: RawEvolutionChainLink) =>
		Object.fromEntries(evolutionReachByForm(root).map((r) => [r.varietyName, r]));

	it("makes plain Farfetch'd a leaf with 0 stages while Galarian Farfetch'd keeps its evolution", () => {
		const farfetchd = link("farfetchd", [], [link("sirfetchd", [{ gate: "farfetchd-galar" }])]);
		const r = byVariety(farfetchd);
		expect(r["farfetchd"]).toMatchObject({ isFinalStage: true, evolutionStages: 0 });
		expect(r["farfetchd-galar"]).toMatchObject({ isFinalStage: false, evolutionStages: 1 });
		// Sirfetch'd has no variety of its own, so it is reached as its plain name.
		expect(r["sirfetchd"]).toMatchObject({ isFinalStage: true, evolutionStages: 1 });
	});

	it("keeps the Kanto Mr. Mime family at 1 and the Galarian one at 2", () => {
		const mimeJr = link("mime-jr", [], [
			link("mr-mime", [{}, { evolved: "mr-mime-galar" }], [
				link("mr-rime", [{ gate: "mr-mime-galar" }]),
			]),
		]);
		const r = byVariety(mimeJr);
		expect(r["mr-mime"]).toMatchObject({ isFinalStage: true, evolutionStages: 1 });
		expect(r["mr-mime-galar"]).toMatchObject({ isFinalStage: false, evolutionStages: 2 });
	});

	it("does not diverge for a Meowth-shaped species whose base form also evolves", () => {
		const meowth = link("meowth", [], [
			link("persian", [{}, { gate: "meowth-alola", evolved: "persian-alola" }]),
		]);
		const r = byVariety(meowth);
		expect(r["meowth"]).toMatchObject({ isFinalStage: false, evolutionStages: 1 });
		expect(r["meowth-alola"]).toMatchObject({ isFinalStage: false, evolutionStages: 1 });
	});

	it("keeps whole-family depth across ungated siblings (Applin-shaped)", () => {
		const applin = link("applin", [], [
			link("flapple", [{}]),
			link("dipplin", [{}], [link("hydrapple", [{}])]),
		]);
		const r = byVariety(applin);
		expect(r["flapple"]).toMatchObject({ isFinalStage: true, evolutionStages: 2 });
	});

	it("ignores a gate on a form the app does not model as regional (Deerling seasons)", () => {
		const deerling = link("deerling", [], [
			link("sawsbuck", [{ gate: "deerling-spring" }, { gate: "deerling-summer" }]),
		]);
		const r = byVariety(deerling);
		expect(r["deerling"]).toMatchObject({ isFinalStage: false, evolutionStages: 1 });
		expect(r["deerling-spring"]).toBeUndefined();
	});

	it("splits a Zigzagoon-shaped three-stage line by whether Obstagoon is reachable", () => {
		const zigzagoon = link("zigzagoon", [], [
			link("linoone", [{}, { gate: "zigzagoon-galar", evolved: "linoone-galar" }], [
				link("obstagoon", [{ gate: "linoone-galar" }]),
			]),
		]);
		const r = byVariety(zigzagoon);
		expect(r["zigzagoon"]).toMatchObject({ isFinalStage: false, evolutionStages: 1 });
		expect(r["linoone"]).toMatchObject({ isFinalStage: true, evolutionStages: 1 });
		expect(r["zigzagoon-galar"]).toMatchObject({ isFinalStage: false, evolutionStages: 2 });
		expect(r["linoone-galar"]).toMatchObject({ isFinalStage: false, evolutionStages: 2 });
	});
});

describe("EVOLUTION_STAGE_OVERRIDES wiring", () => {
	it("pins the known regional-gating cases in the committed override table", () => {
		for (const name of ["farfetchd", "mr-mime", "qwilfish", "corsola", "linoone"]) {
			expect(overrides).toHaveProperty([name, "isFinalStage"], true);
		}
		expect(overrides).toHaveProperty(["zigzagoon", "evolutionStages"], 1);
	});

	it("makes toTableRow read the override ahead of the species-wide table", () => {
		// Farfetch'd is dex #83; the species-wide table says it evolves (the
		// family includes Sirfetch'd), the override says THIS row cannot.
		const farfetchd = { ...pokemon, id: 83, name: "farfetchd" };
		const row = toTableRow(farfetchd, { ...species, id: 83, name: "farfetchd" }, null);
		expect(row.isFinalStage).toBe(true);
		expect(row.evolutionStages).toBe(0);
	});

	it("still reads the species-wide table for a form with no override", () => {
		const galar = { ...pokemon, id: 10163, name: "farfetchd-galar" };
		const row = toTableRow(galar, { ...species, id: 83, name: "farfetchd" }, null);
		expect(row.isFinalStage).toBe(false);
		expect(row.evolutionStages).toBe(1);
	});
});

describe("canonicalizeEvolutionChain", () => {
	const renamed = (): RawEvolutionChain => {
		const sirfetchd = link("sirfetchd", [{}]);
		const detail = sirfetchd.evolution_details[0];
		// A fresh PokeAPI response: only the renamed pair, no old names at all.
		const { base_form: _b, evolved_form: _e, ...rest } = detail;
		sirfetchd.evolution_details[0] = {
			...rest,
			required_pokemon_form: { name: "farfetchd-galar", url: "" },
			evolved_pokemon_form: null,
		} as unknown as typeof detail;
		return { id: 1, chain: link("farfetchd", [], [sirfetchd]) };
	};

	it("copies the renamed fields onto base_form / evolved_form", () => {
		const out = canonicalizeEvolutionChain(renamed());
		expect(out.chain.evolves_to[0].evolution_details[0].base_form?.name).toBe("farfetchd-galar");
	});

	it("lets the rest of the pipeline see the gate", () => {
		const r = evolutionReachByForm(canonicalizeEvolutionChain(renamed()).chain);
		expect(r.find((x) => x.varietyName === "farfetchd")?.isFinalStage).toBe(true);
	});

	it("returns the same object for a chain already in the old format", () => {
		expect(canonicalizeEvolutionChain(chain)).toBe(chain);
	});

	// Live Eevee/Pikachu chains (2026-11): required_pokemon_form names the
	// parent's own default variety on every entry.
	const defaultGated = (): RawEvolutionChain => {
		const gated = (name: string, evolved: string | null = null) => {
			const l = link(name, [{}]);
			const { base_form: _b, evolved_form: _e, ...rest } = l.evolution_details[0];
			l.evolution_details[0] = {
				...rest,
				required_pokemon_form: { name: "eevee", url: "" },
				evolved_pokemon_form: evolved ? { name: evolved, url: "" } : null,
			} as unknown as typeof l.evolution_details[0];
			return l;
		};
		return { id: 67, chain: link("eevee", [], [gated("vaporeon"), gated("jolteon", "jolteon")]) };
	};

	it("drops a form that only names the species' own default variety (Eevee)", () => {
		const out = canonicalizeEvolutionChain(defaultGated());
		// Absent (undefined) or null: every reader tests these for truthiness.
		expect(out.chain.evolves_to.map((c) => !!c.evolution_details[0].base_form)).toEqual([false, false]);
		expect(out.chain.evolves_to[1].evolution_details[0].evolved_form).toBeFalsy();
		expect(normalizeEvolutionChain(out.chain).children.map((c) => c.name)).toEqual(["vaporeon", "jolteon"]);
	});
});

describe("sortBySlot", () => {
	it("orders by slot", () => {
		const out = sortBySlot([{ slot: 2, n: "b" }, { slot: 1, n: "a" }, { slot: 3, n: "c" }]);
		expect(out.map((x) => x.n)).toEqual(["a", "b", "c"]);
	});

	it("does not reorder the input array (StoredPokemon sits in a shared mem cache)", () => {
		const input = [{ slot: 2, n: "b" }, { slot: 1, n: "a" }];
		sortBySlot(input);
		expect(input.map((x) => x.n)).toEqual(["b", "a"]);
	});
});

// Live PokeAPI chains as served 2026-11 (empty fields trimmed, keyed by root
// species): pokemon-form references, cosmetic forms in the form fields,
// default forms named, one entry per game with is_default on the current
// method. See canonicalizeEvolutionChain.
describe("live evolution chains (2026-11)", () => {
	const raw = liveChains as unknown as Record<string, RawEvolutionChain>;
	const chainOf = (root: string) => canonicalizeEvolutionChain(raw[root]).chain;
	// Stub for the repository's species-varieties lookup (live 2026-11-21,
	// Megas and Gigantamax left out): only species with more than one
	// pokemon; a cosmetic form ("vivillon-polar") is in no list.
	const speciesVarieties: Record<number, [string, number][]> = {
		26: [["raichu", 26], ["raichu-alola", 10100]],
		103: [["exeggutor", 103], ["exeggutor-alola", 10114]],
		122: [["mr-mime", 122], ["mr-mime-galar", 10168]],
		413: [["wormadam-plant", 413], ["wormadam-sandy", 10004], ["wormadam-trash", 10005]],
		678: [["meowstic-male", 678], ["meowstic-female", 10025]],
		711: [["gourgeist-average", 711], ["gourgeist-small", 10030], ["gourgeist-large", 10031], ["gourgeist-super", 10032]],
		745: [["lycanroc-midday", 745], ["lycanroc-midnight", 10126], ["lycanroc-dusk", 10152]],
		849: [["toxtricity-amped", 849], ["toxtricity-low-key", 10184]],
		892: [["urshifu-single-strike", 892], ["urshifu-rapid-strike", 10191]],
		902: [["basculegion-male", 902], ["basculegion-female", 10248]],
		925: [["maushold-family-of-four", 925], ["maushold-family-of-three", 10257]],
		982: [["dudunsparce-two-segment", 982], ["dudunsparce-three-segment", 10255]],
	};
	const idOf = (dexNumber: number) =>
		Promise.resolve((speciesVarieties[dexNumber] ?? []).map(([name, id]): SpeciesVariety => ({ name, id })));
	const resolvedDefault = (root: string) => resolveEvolutionVarietyIds(normalizeEvolutionChain(chainOf(root)), idOf);
	const edges = (node: EvolutionNode, out: string[] = []): string[] => {
		for (const c of node.children) {
			out.push(`${node.name}>${c.name}#${c.id}: ${describeEvolutionRequirement(c)}`);
			edges(c, out);
		}
		return out;
	};
	const speciesIn = (link: RawEvolutionChainLink, out: string[] = []): string[] => {
		out.push(link.species.name);
		for (const c of link.evolves_to) speciesIn(c, out);
		return out;
	};

	it("shows every family member a cosmetic or default form used to gate away", async () => {
		const shown = async (root: string) => edges(await resolvedDefault(root)).map((e) => e.split(">")[1].split("#")[0]);
		expect(await shown("eevee")).toEqual([
			"vaporeon", "jolteon", "flareon", "espeon", "umbreon", "leafeon", "glaceon", "sylveon",
		]);
		expect(await shown("pumpkaboo")).toContain("gourgeist");
		expect(await shown("burmy")).toEqual(expect.arrayContaining(["wormadam", "mothim"]));
		expect(await shown("scatterbug")).toEqual(["spewpa", "vivillon"]);
		expect(await shown("flabebe")).toEqual(["floette", "florges"]);
		expect(await shown("sinistea")).toEqual(["polteageist"]);
		expect(await shown("poltchageist")).toEqual(["sinistcha"]);
		expect(await shown("basculin")).toContain("basculegion");
		expect(await shown("pichu")).toEqual(["pikachu", "raichu", "raichu"]);
	});

	it("labels each evolution with the method current games use (is_default)", async () => {
		const eevee = edges(await resolvedDefault("eevee"));
		expect(eevee).toContain("eevee>leafeon#470: leaf stone");
		expect(eevee).toContain("eevee>glaceon#471: ice stone");
		expect(eevee).toContain("eevee>sylveon#700: Friendship (Fairy move)");
		expect(edges(await resolvedDefault("magnemite"))).toContain("magneton>magnezone#462: thunder stone");
		expect(edges(await resolvedDefault("crabrawler"))).toEqual(["crabrawler>crabominable#740: ice stone"]);
		expect(edges(await resolvedDefault("cyndaquil"))[0]).toBe("cyndaquil>quilava#156: Lv. 14");
	});

	it("gives each real variety outcome its own card (Lycanroc Midday/Midnight/Dusk)", async () => {
		expect(edges(await resolvedDefault("rockruff"))).toEqual([
			"rockruff>lycanroc#745: Lv. 25 (Day)",
			"rockruff>lycanroc#10126: Lv. 25 (Night)",
			"rockruff>lycanroc#10152: Lv. 25 (Dusk)",
		]);
		expect(collectChainIds(await resolvedDefault("espurr"))).toEqual([677, 678, 10025]);
	});

	it("labels sibling cards of one species by their variety, and nothing else", async () => {
		const labels = async (root: string) => {
			const out: string[] = [];
			const walk = (n: EvolutionNode) => {
				for (const c of n.children) {
					out.push(`${c.formLabel ?? "-"} ${c.name}`);
					walk(c);
				}
			};
			walk(await resolvedDefault(root));
			return out;
		};
		expect(await labels("rockruff")).toEqual(["midday lycanroc", "midnight lycanroc", "dusk lycanroc"]);
		expect(await labels("burmy")).toEqual(["plant wormadam", "sandy wormadam", "trash wormadam", "- mothim"]);
		expect(await labels("toxel")).toEqual(["amped toxtricity", "low key toxtricity"]);
		expect(await labels("espurr")).toEqual(["male meowstic", "female meowstic"]);
		expect(await labels("kubfu")).toEqual(["single strike urshifu", "rapid strike urshifu"]);
		expect(await labels("pumpkaboo")).toEqual(["average gourgeist", "small gourgeist", "large gourgeist", "super gourgeist"]);
		// A lone card, a regional sibling, and merged cosmetic forms stay unlabelled.
		expect(await labels("pichu")).toEqual(["- pikachu", "- raichu", "Alolan raichu"]);
		expect(await labels("scatterbug")).toEqual(["- spewpa", "- vivillon"]);
		expect(await labels("cyndaquil")).toEqual(["- quilava", "- typhlosion"]);
	});

	// No chain in the fixture has a lone card whose default variety carries a
	// suffix; Darmanitan's is "darmanitan-standard" (live 2026-11-21).
	it("labels a nature split by its side and a hidden roll by its chance", async () => {
		expect(edges(await resolvedDefault("toxel"))).toEqual([
			"toxel>toxtricity#849: Lv. 30 (Amped nature)",
			"toxel>toxtricity#10184: Lv. 30 (Low Key nature)",
		]);
		expect(edges(await resolvedDefault("wurmple"))).toEqual([
			"wurmple>silcoon#266: Lv. 7 (50% chance)",
			"silcoon>beautifly#267: Lv. 10",
			"wurmple>cascoon#268: Lv. 7 (50% chance)",
			"cascoon>dustox#269: Lv. 10",
		]);
		expect(edges(await resolvedDefault("tandemaus"))).toEqual([
			"tandemaus>maushold#925: Lv. 25 (99% chance)",
			"tandemaus>maushold#10257: Lv. 25 (1% chance)",
		]);
		expect(edges(await resolvedDefault("dunsparce"))).toEqual([
			"dunsparce>dudunsparce#982: Knows hyper drill (99% chance)",
			"dunsparce>dudunsparce#10255: Knows hyper drill (1% chance)",
		]);
		// Alcremie's spins carry no chance, and merge into one card anyway.
		const alcremie = edges(await resolvedDefault("milcery"));
		expect(alcremie).toHaveLength(1);
		expect(alcremie[0]).not.toMatch(/chance/);
	});

	it("leaves a lone card unlabelled even when its default variety has a suffix", async () => {
		const darmanitan = { ...normalizeEvolutionChain(chainOf("cyndaquil")).children[0], id: 555, dexNumber: 555, name: "darmanitan", children: [] };
		const darumaka = { ...darmanitan, id: 554, dexNumber: 554, name: "darumaka", children: [darmanitan] };
		const varieties = (dexNumber: number) =>
			Promise.resolve(dexNumber === 555 ? [{ name: "darmanitan-standard", id: 555 }, { name: "darmanitan-zen", id: 10017 }] : []);
		expect((await resolveEvolutionVarietyIds(darumaka, varieties)).children[0].formLabel).toBeNull();
	});

	it("merges cosmetic outcomes into one card per pokemon (Vivillon, Alcremie)", async () => {
		expect(collectChainIds(await resolvedDefault("scatterbug"))).toEqual([664, 665, 666]);
		expect(collectChainIds(await resolvedDefault("milcery"))).toEqual([868, 869]);
		expect(collectChainIds(await resolvedDefault("flabebe"))).toEqual([669, 670, 671]);
	});

	it("still gates regional branches (Meowth, Farfetch'd) and follows a viewed regional form", async () => {
		expect(edges(await resolvedDefault("meowth"))).toEqual(["meowth>persian#53: Lv. 28"]);
		expect(edges(await resolvedDefault("farfetchd"))).toEqual([]);
		const alolan = normalizeEvolutionChainForViewed(chainOf("meowth"), {
			id: 10107,
			pokemonName: "meowth-alola",
			speciesName: "meowth",
		});
		expect(alolan.children.map((c) => c.formLabel)).toEqual(["Alolan"]);
	});

	it("keeps every species on its own page", () => {
		for (const root of Object.keys(raw)) {
			const chain = chainOf(root);
			for (const species of speciesIn(chain)) {
				const viewed = normalizeEvolutionChainForViewed(chain, { id: -1, pokemonName: species, speciesName: species });
				const names: string[] = [];
				const walk = (n: EvolutionNode) => {
					names.push(n.name);
					n.children.forEach(walk);
				};
				walk(viewed);
				expect(names, `${species} in ${root}'s chain`).toContain(species);
			}
		}
	});

	it("flags a chain cached before is_default existed, and not a current one", () => {
		expect(evolutionChainPredatesDefaults(chain)).toBe(true);
		expect(evolutionChainPredatesDefaults(raw.eevee)).toBe(false);
	});
});

