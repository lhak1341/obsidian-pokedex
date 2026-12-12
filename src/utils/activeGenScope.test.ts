import { describe, expect, it } from "vitest";
import bulbasaurSpecies from "../data/__fixtures__/bulbasaur-species.json";
import { bulbasaur } from "../data/__fixtures__/fakes";
import pastAbilities from "../data/__fixtures__/past-abilities-2026-12.json";
import pastStats from "../data/__fixtures__/past-stats-2026-12.json";
import pastTypes from "../data/__fixtures__/past-types-2026-12.json";
import { makeRow } from "../data/__fixtures__/rows";
import { toChainMember, toEntry, toMegaFormDetail, toStoredPokemon, toTableRow } from "../data/normalize";
import type { PokedexTableRow } from "../data/types";
import { offeredAbilities } from "./abilityOptions";
import { scopeChainMembers, scopeMegaForm, scopeRowsToActiveGen, scopeToActiveGen } from "./activeGenScope";
import { FIELDS, formatEvYield } from "./fields";
import { EMPTY_FILTERS, filterPokemon } from "./filterPokemon";
import { QUIRKS } from "./quirksAndTraits";
import { sortPokemon } from "./sortPokemon";

const encountersAt = (locations: PokedexTableRow["encounterLocationsAllGens"], activeGen: number) =>
	scopeToActiveGen(makeRow({ encounterLocationsAllGens: locations }), activeGen).encounterLocations;

const heldItemsAt = (heldItemsAllGens: PokedexTableRow["heldItemsAllGens"], activeGen: number) =>
	scopeToActiveGen(makeRow({ heldItemsAllGens }), activeGen).heldItems;

// A row as the repository builds it, from what PokeAPI serves for this pokemon
// (past-stats-2026-12.json) on top of the bulbasaur fixture's other fields.
const realRow = (name: Exclude<keyof typeof pastStats, "alakazam-mega">) =>
	toTableRow(toStoredPokemon({ ...bulbasaur, ...pastStats[name] }), bulbasaurSpecies, null);

describe("scopeToActiveGen: base stats and EV yield", () => {
	const at = (name: Parameters<typeof realRow>[0], activeGen: number) => scopeToActiveGen(realRow(name), activeGen);

	it("shows Pikachu's old Defense and Sp. Def through Gen 5 (changed in Gen 6)", () => {
		const old = { hp: 35, attack: 55, defense: 30, specialAttack: 50, specialDefense: 40, speed: 90 };
		expect(at("pikachu", 3).stats).toEqual(old);
		expect(at("pikachu", 5).stats).toEqual(old);
		expect(at("pikachu", 6).stats).toEqual({ ...old, defense: 40, specialDefense: 50 });
	});

	it("shows Arbok's old Attack through Gen 6, and six stats at Gen 1 and 2 without PokeAPI's Gen 1 Special", () => {
		const old = { hp: 60, attack: 85, defense: 69, specialAttack: 65, specialDefense: 79, speed: 80 };
		for (const gen of [1, 2, 6]) expect(at("arbok", gen).stats, `Gen ${gen}`).toEqual(old);
		expect(at("arbok", 7).stats).toEqual({ ...old, attack: 95 });
	});

	it("shows Aegislash's old defenses through Gen 7 (changed in Gen 8), below its own first generation too", () => {
		for (const gen of [5, 7]) expect(at("aegislash-shield", gen).stats, `Gen ${gen}`).toMatchObject({ defense: 150, specialDefense: 150 });
		expect(at("aegislash-shield", 8).stats).toMatchObject({ defense: 140, specialDefense: 140 });
	});

	it("shows Cresselia's old defenses through Gen 8 (changed in Gen 9)", () => {
		expect(at("cresselia", 8).stats).toMatchObject({ defense: 120, specialDefense: 130 });
		expect(at("cresselia", 9).stats).toMatchObject({ defense: 110, specialDefense: 120 });
	});

	it("shows Blissey's old EV yield through Gen 3, Gen 1 and 2 included, with its stats unchanged", () => {
		for (const gen of [1, 2, 3]) expect(at("blissey", gen).evYield, `Gen ${gen}`).toEqual([{ stat: "hp", amount: 2 }]);
		expect(at("blissey", 4).evYield).toEqual([{ stat: "hp", amount: 3 }]);
		expect(at("blissey", 3).stats).toEqual(at("blissey", 4).stats);
	});

	// Gen 3 Duskull yields both, in the game as here.
	it("brings back a yield that became 0, and drops one that was 0", () => {
		expect(at("duskull", 3).evYield).toEqual([{ stat: "defense", amount: 1 }, { stat: "specialDefense", amount: 1 }]);
		expect(at("duskull", 4).evYield).toEqual([{ stat: "specialDefense", amount: 1 }]);

		// Made up: every real past 0 against a yield today is one of
		// PokeAPI's errors (the next test).
		const raw = pastStats.duskull;
		const wasZero = { ...raw.past_stats[0], stats: [{ ...raw.stats[4], effort: 0 }] };
		const row = toTableRow(toStoredPokemon({ ...bulbasaur, ...raw, past_stats: [wasZero] }), bulbasaurSpecies, null);
		expect(scopeToActiveGen(row, 3).evYield).toEqual([]);
		expect(scopeToActiveGen(row, 4).evYield).toEqual([{ stat: "specialDefense", amount: 1 }]);
	});

	// Yields from the games (WRONG_PAST_EV_YIELDS names the sources). PokeAPI's
	// past entries say otherwise for Gen 5 or 6 and everything before.
	it("ignores PokeAPI's wrong past EV yields, and keeps the same entries' base stats", () => {
		const yields = {
			raichu: "3 Spe", alakazam: "3 SpA", electrode: "2 Spe", delcatty: "1 HP, 1 Spe", stoutland: "3 Atk", beartic: "2 Atk",
		} as const;
		for (const name of Object.keys(yields) as (keyof typeof yields)[]) {
			for (const gen of [1, 3, 5, 6, 7, 9]) expect(formatEvYield(at(name, gen)), `${name} Gen ${gen}`).toBe(yields[name]);
		}
		expect(at("raichu", 5).stats.speed).toBe(100);
		expect(at("raichu", 6).stats.speed).toBe(110);
	});

	it("takes the earliest entry at or after the Active Gen for each stat, whatever order they are served in", () => {
		const [gen1, gen5] = pastStats.pikachu.past_stats;
		const gen3 = {
			generation: { name: "generation-iii", url: "https://pokeapi.co/api/v2/generation/3/" },
			stats: [{ base_stat: 20, effort: 0, stat: { name: "defense", url: "" } }],
		};
		const row = toTableRow(
			toStoredPokemon({ ...bulbasaur, ...pastStats.pikachu, past_stats: [gen5, gen3, gen1] }), bulbasaurSpecies, null,
		);
		expect(scopeToActiveGen(row, 3).stats).toMatchObject({ defense: 20, specialDefense: 40 });
		expect(scopeToActiveGen(row, 4).stats).toMatchObject({ defense: 30, specialDefense: 40 });
	});

	it("does not change the source row", () => {
		const row = realRow("pikachu");
		const before = structuredClone(row);
		scopeToActiveGen(row, 3);
		expect(row).toEqual(before);
	});

	it("feeds the columns, Total, sort, stat filter, EV yield and EV filter the same scoped values", () => {
		// PokeAPI's Pikachu plus a made-up Defense yield through Gen 5, since no
		// real pokemon changed a stat and its yield: one row answers for both.
		const [gen1, gen5Entry] = pastStats.pikachu.past_stats;
		const yieldedDefense = { ...gen5Entry, stats: gen5Entry.stats.map((s) => (s.stat.name === "defense" ? { ...s, effort: 1 } : s)) };
		const pikachu = {
			...toTableRow(
				toStoredPokemon({ ...bulbasaur, ...pastStats.pikachu, past_stats: [gen1, yieldedDefense] }), bulbasaurSpecies, null,
			),
			name: "pikachu",
		};
		const other = makeRow({
			id: 1, name: "other",
			stats: { hp: 45, attack: 49, defense: 35, specialAttack: 65, specialDefense: 65, speed: 45 },
			evYield: [{ stat: "hp", amount: 1 }],
		});
		const gen5 = scopeRowsToActiveGen([pikachu, other], 5);
		const gen6 = scopeRowsToActiveGen([pikachu, other], 6);
		const renderOf = (key: string, row: (typeof gen5)[number]): string => {
			const field = FIELDS.find((f) => f.key === key);
			if (!field || field.custom) throw new Error(`no text Field "${key}"`);
			return field.render(row);
		};
		const names = (found: typeof gen5) => found.map((r) => r.name);

		expect([renderOf("defense", gen5[0]), renderOf("total", gen5[0])]).toEqual(["30", "300"]);
		expect([renderOf("defense", gen6[0]), renderOf("total", gen6[0])]).toEqual(["40", "320"]);

		expect(names(sortPokemon(gen5, "defense", "asc"))).toEqual(["pikachu", "other"]);
		expect(names(sortPokemon(gen6, "defense", "asc"))).toEqual(["other", "pikachu"]);

		const sturdy = { ...EMPTY_FILTERS, statRanges: { defense: { min: 36, max: 255 } } };
		expect(names(filterPokemon(gen5, sturdy))).toEqual([]);
		expect(names(filterPokemon(gen6, sturdy))).toEqual(["pikachu"]);

		expect(formatEvYield(gen5[0])).toBe("1 Def, 2 Spe");
		expect(formatEvYield(gen6[0])).toBe("2 Spe");
		const defenseEvs = { ...EMPTY_FILTERS, evStats: ["defense" as const] };
		expect(names(filterPokemon(gen5, defenseEvs))).toEqual(["pikachu"]);
		expect(names(filterPokemon(gen6, defenseEvs))).toEqual([]);
	});
});

// A row as the repository builds it, from the typing PokeAPI serves for this
// pokemon (past-types-2026-12.json) on top of the bulbasaur fixture's other fields.
const typedRow = (name: Exclude<keyof typeof pastTypes, "gardevoir-mega">) =>
	toTableRow(toStoredPokemon({ ...bulbasaur, ...pastTypes[name] }), bulbasaurSpecies, null);

describe("scopeToActiveGen: typing", () => {
	const typesAt = (name: Parameters<typeof typedRow>[0], activeGen: number) => scopeToActiveGen(typedRow(name), activeGen).types;

	it("shows Magnemite as pure Electric at Gen 1 and Electric/Steel from Gen 2", () => {
		expect(typesAt("magnemite", 1)).toEqual(["electric"]);
		expect(typesAt("magnemite", 2)).toEqual(["electric", "steel"]);
	});

	it("shows the whole pre-Fairy typing through Gen 5 (Clefairy, Togetic)", () => {
		expect(typesAt("clefairy", 5)).toEqual(["normal"]);
		expect(typesAt("clefairy", 6)).toEqual(["fairy"]);
		expect(typesAt("togetic", 5)).toEqual(["normal", "flying"]);
		expect(typesAt("togetic", 6)).toEqual(["fairy", "flying"]);
		expect(typesAt("gardevoir", 3)).toEqual(["psychic"]);
	});

	it("takes the earliest entry at or after the Active Gen, whatever order they are served in", () => {
		const [gen1] = pastTypes.magnemite.past_types;
		const gen3 = { generation: { name: "generation-iii", url: "https://pokeapi.co/api/v2/generation/3/" }, types: [{ slot: 1, type: { name: "steel", url: "" } }] };
		const row = toTableRow(toStoredPokemon({ ...bulbasaur, ...pastTypes.magnemite, past_types: [gen3, gen1] }), bulbasaurSpecies, null);
		expect(scopeToActiveGen(row, 1).types).toEqual(["electric"]);
		expect(scopeToActiveGen(row, 2).types).toEqual(["steel"]);
	});

	it("keeps a newer Pokémon's oldest known typing below its own generation (Sylveon at Gen 3)", () => {
		expect(typesAt("sylveon", 3)).toEqual(["fairy"]);
	});

	it("leaves the Type filter to the scoped typing", () => {
		const names = (gen: number) =>
			filterPokemon(scopeRowsToActiveGen([typedRow("clefairy")], gen), { ...EMPTY_FILTERS, types: ["normal"] }).map((r) => r.name);
		expect(names(5)).toEqual(["bulbasaur"]);
		expect(names(6)).toEqual([]);
	});

	// The table's Type column, Card view and the detail badges all draw the
	// Active Gen row's types; the evolution card draws its Chain member's.
	it("gives the badges, the Type filter and the evolution card one typing", () => {
		const pokemon = toStoredPokemon({ ...bulbasaur, ...pastTypes.togetic });
		const row = toTableRow(pokemon, bulbasaurSpecies, null);
		const members = { [row.id]: toChainMember(pokemon, null) };
		for (const [gen, typing] of [[5, ["normal", "flying"]], [6, ["fairy", "flying"]]] as const) {
			const [scoped] = scopeRowsToActiveGen([row], gen);
			const matchedBy = (type: string) => filterPokemon([scoped], { ...EMPTY_FILTERS, types: [type] }).length === 1;
			expect(scoped.types, `badges at Gen ${gen}`).toEqual(typing);
			expect(scopeChainMembers(members, gen)[row.id].types, `evolution card at Gen ${gen}`).toEqual(typing);
			expect(typing.every(matchedBy), `Type filter at Gen ${gen}`).toBe(true);
			expect(matchedBy(gen === 5 ? "fairy" : "normal"), `Type filter at Gen ${gen}`).toBe(false);
		}
	});
});

// A row as the repository builds it, from the abilities PokeAPI serves for this
// pokemon (past-abilities-2026-12.json) on top of the bulbasaur fixture's other fields.
type AbilityFixture = Exclude<keyof typeof pastAbilities, "gengar-mega">;
const abilityPokemon = (name: AbilityFixture) => toStoredPokemon({ ...bulbasaur, ...pastAbilities[name] });
const abilityRow = (name: AbilityFixture) => toTableRow(abilityPokemon(name), bulbasaurSpecies, null);

describe("scopeToActiveGen: abilities", () => {
	const abilitiesAt = (name: AbilityFixture, activeGen: number) =>
		scopeToActiveGen(abilityRow(name), activeGen).abilities.map((a) => (a.isHidden ? `${a.name} (hidden)` : a.name));

	it("shows Gengar's Levitate through Gen 6 and Cursed Body from Gen 7", () => {
		expect(abilitiesAt("gengar", 6)).toEqual(["levitate"]);
		expect(abilitiesAt("gengar", 7)).toEqual(["cursed-body"]);
	});

	// Two past entries layered on one pokemon: slot 2 empty through Gen 3,
	// slot 3 empty through Gen 4.
	it("adds Clefairy's second ability in Gen 4 and its hidden one in Gen 5, and shows Gen 1 and 2 as Gen 3", () => {
		for (const gen of [1, 2, 3]) expect(abilitiesAt("clefairy", gen), `Gen ${gen}`).toEqual(["cute-charm"]);
		expect(abilitiesAt("clefairy", 4)).toEqual(["cute-charm", "magic-guard"]);
		expect(abilitiesAt("clefairy", 5)).toEqual(["cute-charm", "magic-guard", "friend-guard (hidden)"]);
	});

	it("keeps a newer Pokémon's hidden ability below Gen 5 (Sylveon at Gen 3)", () => {
		expect(abilitiesAt("sylveon", 3)).toEqual(["cute-charm", "pixilate (hidden)"]);
	});

	// PokeAPI has no "empty through Gen 4" entry for Zapdos, only its Gen 5
	// hidden ability, so no rule of this app hides it earlier.
	it("hides a hidden ability only where PokeAPI dates it (Zapdos keeps Lightning Rod at Gen 4)", () => {
		expect(abilitiesAt("zapdos", 4)).toEqual(["pressure", "lightning-rod (hidden)"]);
		expect(abilitiesAt("zapdos", 6)).toEqual(["pressure", "static (hidden)"]);
	});

	it("takes the earliest entry at or after the Active Gen for each slot, whatever order they are served in", () => {
		const raw = pastAbilities.clefairy;
		const [gen3, gen4] = raw.past_abilities;
		// Made up: a second slot through Gen 4 that differs from the real empty one
		// through Gen 3, so the two entries disagree on one slot and served newest
		// first, the newer would win if order decided.
		const gen4WithSlot2 = {
			...gen4,
			abilities: [...gen4.abilities, { is_hidden: false, slot: 2, ability: { name: "sturdy", url: "" } }],
		};
		const row = toTableRow(
			toStoredPokemon({ ...bulbasaur, ...raw, past_abilities: [gen4WithSlot2, gen3] }), bulbasaurSpecies, null,
		);
		expect(scopeToActiveGen(row, 3).abilities.map((a) => a.name)).toEqual(["cute-charm"]);
		expect(scopeToActiveGen(row, 4).abilities.map((a) => a.name)).toEqual(["cute-charm", "sturdy"]);
		expect(scopeToActiveGen(row, 5).abilities.map((a) => a.name)).toEqual(["cute-charm", "magic-guard", "friend-guard"]);
	});

	// Made up: no pokemon has one ability in two regular slots at any Active
	// Gen (checked over all 1,351 PokeAPI records, 2026-12), but the Abilities
	// panel keys its list by name and would throw on a repeat.
	it("lists an ability held in two regular slots once", () => {
		const raw = pastAbilities.gengar;
		const secondSlot = { ...raw.past_abilities[0], abilities: [{ ...raw.past_abilities[0].abilities[0], slot: 2 }] };
		const row = toTableRow(
			toStoredPokemon({ ...bulbasaur, ...raw, abilities: [...raw.abilities, { ...raw.abilities[0], slot: 2 }], past_abilities: [secondSlot] }),
			bulbasaurSpecies, null,
		);
		expect(scopeToActiveGen(row, 7).abilities).toEqual([{ name: "cursed-body", isHidden: false }]);
		expect(scopeToActiveGen(row, 6).abilities).toEqual([
			{ name: "cursed-body", isHidden: false }, { name: "levitate", isHidden: false },
		]);
	});

	// The Abilities panel draws the scoped entry's abilities; the Ability
	// filter, its list and the Quirks read the scoped row's.
	it("gives the Abilities panel, the Ability filter, its list and the Compound Eyes quirk one set of abilities", () => {
		const noImages = { sprite: null, artwork: null, shiny: null, shinyArtwork: null };
		const entry = toEntry(abilityPokemon("dustox"), bulbasaurSpecies, null, noImages);
		const row = abilityRow("dustox");
		const compoundEyes = QUIRKS.find((q) => q.key === "compound-eyes");
		if (!compoundEyes) throw new Error("no Compound Eyes quirk");
		for (const [gen, names] of [[4, ["shield-dust"]], [5, ["shield-dust", "compound-eyes"]]] as const) {
			const [scoped] = scopeRowsToActiveGen([row], gen);
			const matchedBy = (ability: string) => filterPokemon([scoped], { ...EMPTY_FILTERS, abilities: [ability] }).length === 1;
			expect(scopeToActiveGen(entry, gen).abilities.map((a) => a.name), `panel at Gen ${gen}`).toEqual(names);
			expect(offeredAbilities([scoped], []), `Ability list at Gen ${gen}`).toEqual([...names].sort());
			expect(names.every(matchedBy), `Ability filter at Gen ${gen}`).toBe(true);
			expect(matchedBy("compound-eyes"), `Ability filter at Gen ${gen}`).toBe(gen === 5);
			expect(compoundEyes.matches(scoped), `Compound Eyes at Gen ${gen}`).toBe(gen === 5);
		}
	});
});

describe("scopeMegaForm", () => {
	const noImages = { sprite: null, artwork: null, shiny: null, shinyArtwork: null };
	const megaAlakazam = toMegaFormDetail({ ...bulbasaur, ...pastStats["alakazam-mega"] }, noImages);

	it("shows Mega Alakazam's old Sp. Def through Gen 6, and below Gen 6 as the oldest known value", () => {
		for (const gen of [1, 3, 6]) expect(scopeMegaForm(megaAlakazam, gen).stats.specialDefense, `Gen ${gen}`).toBe(95);
		expect(scopeMegaForm(megaAlakazam, 7).stats).toEqual({
			hp: 55, attack: 50, defense: 65, specialAttack: 175, specialDefense: 105, speed: 150,
		});
	});

	it("keeps Mega Gardevoir's Fairy typing below Gen 6, where its base form is Psychic", () => {
		const megaGardevoir = toMegaFormDetail({ ...bulbasaur, ...pastTypes["gardevoir-mega"] }, noImages);
		expect(scopeMegaForm(megaGardevoir, 3).types).toEqual(["psychic", "fairy"]);
	});

	it("shows a Mega form's abilities, which PokeAPI dates in no generation", () => {
		const megaGengar = toMegaFormDetail({ ...bulbasaur, ...pastAbilities["gengar-mega"] }, noImages);
		expect(scopeMegaForm(megaGengar, 3).abilities).toEqual([{ name: "shadow-tag", isHidden: false }]);
	});

	it("carries no every-generation field", () => {
		expect(Object.keys(scopeMegaForm(megaAlakazam, 3)).filter((key) => key.endsWith("AllGens"))).toEqual([]);
	});
});

describe("scopeToActiveGen: held items", () => {
	it("keeps only rarities from the Active Gen", () => {
		const items = [{ name: "oran-berry", rarities: [{ value: 50, generationId: 3 }, { value: 30, generationId: 4 }] }];
		expect(heldItemsAt(items, 3)).toEqual([{ name: "oran-berry", rarities: [50] }]);
		expect(heldItemsAt(items, 4)).toEqual([{ name: "oran-berry", rarities: [30] }]);
	});

	it("drops an item entirely when it has no rarity in the Active Gen", () => {
		// Absorb Bulb: Diamond/Pearl only (Gen 4) — should disappear at Active Gen 3.
		expect(heldItemsAt([{ name: "absorb-bulb", rarities: [{ value: 5, generationId: 4 }] }], 3)).toEqual([]);
	});

	it("returns an empty list for a species with no held items", () => {
		expect(heldItemsAt([], 3)).toEqual([]);
	});
});

describe("scopeToActiveGen: encounter locations", () => {
	it("keeps only locations from the Active Gen, sorted, carrying their region and method", () => {
		const locations = [
			{ name: "viridian-forest-area", generationId: 1, region: "kanto", method: null, tradeFor: null },
			{ name: "route-1-area", generationId: 1, region: "kanto", method: null, tradeFor: null },
			{ name: "kanto-route-1-area", generationId: 7, region: "kanto", method: null, tradeFor: null },
		];
		expect(encountersAt(locations, 1)).toEqual([
			{ name: "route-1-area", region: "kanto", method: null, tradeFor: null },
			{ name: "viridian-forest-area", region: "kanto", method: null, tradeFor: null },
		]);
		expect(encountersAt(locations, 7)).toEqual([{ name: "kanto-route-1-area", region: "kanto", method: null, tradeFor: null }]);
	});

	it("carries method/tradeFor through for an NPC-trade spot (Jynx: trade a Poliwhirl in Cerulean City)", () => {
		const locations = [
			{ name: "cerulean-city-area", generationId: 3, region: "kanto", method: "trade" as const, tradeFor: "poliwhirl" },
		];
		expect(encountersAt(locations, 3))
			.toEqual([{ name: "cerulean-city-area", region: "kanto", method: "trade", tradeFor: "poliwhirl" }]);
	});

	it("carries method through for a gift/egg spot", () => {
		const locations = [{ name: "pallet-town-area", generationId: 3, region: "kanto", method: "gift" as const, tradeFor: null }];
		expect(encountersAt(locations, 3)).toEqual([{ name: "pallet-town-area", region: "kanto", method: "gift", tradeFor: null }]);
	});

	it("dedupes a location repeated across multiple games of the same generation", () => {
		const locations = [
			{ name: "route-1-area", generationId: 1, region: "kanto", method: null, tradeFor: null },
			{ name: "route-1-area", generationId: 1, region: "kanto", method: null, tradeFor: null },
		];
		expect(encountersAt(locations, 1)).toEqual([{ name: "route-1-area", region: "kanto", method: null, tradeFor: null }]);
	});

	it("returns an empty list for a generation with no encounters", () => {
		expect(encountersAt([{ name: "route-1-area", generationId: 1, region: "kanto", method: null, tradeFor: null }], 3))
			.toEqual([]);
		expect(encountersAt([], 1)).toEqual([]);
	});
});

describe("scopeToActiveGen: the scoped row", () => {
	it("carries no every-generation field, so nothing downstream can read one", () => {
		const scoped = scopeToActiveGen(makeRow({ heldItemsAllGens: [], encounterLocationsAllGens: [] }), 3);
		expect(Object.keys(scoped).filter((key) => key.endsWith("AllGens"))).toEqual([]);
	});

	// The table rescopes every row on each streamed update and draws every row
	// (ADR-0014): a new object per row per update would re-render them all.
	it("returns the identical object for the same row at the same Active Gen", () => {
		const row = makeRow({ id: 25 });
		const first = scopeToActiveGen(row, 3);
		expect(scopeToActiveGen(row, 3)).toBe(first);
		expect(scopeRowsToActiveGen([row], 3)[0]).toBe(first);
	});

	it("rescopes when the Active Gen changes or the row object is replaced", () => {
		const row = makeRow({ id: 25 });
		const gen3 = scopeToActiveGen(row, 3);
		const gen6 = scopeToActiveGen(row, 6);
		expect(gen6).not.toBe(gen3);
		expect(scopeToActiveGen(row, 3)).not.toBe(gen6);
		expect(scopeToActiveGen({ ...row }, 3)).not.toBe(scopeToActiveGen(row, 3));
	});
});
