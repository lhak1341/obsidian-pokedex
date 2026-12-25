import { describe, expect, it } from "vitest";
import {
	ENCOUNTER_LOCATIONS,
	EVOLUTION_STAGES,
	FLAVOR_TEXT_TABS_BY_GEN,
	FOSSIL_IDS,
	GENERATIONS,
	HELD_ITEMS_FROM_GEN,
	IS_FINAL_EVOLUTION_STAGE,
	MOVE_VERSION_TABS_BY_GEN,
	REGIONAL_FORMS,
	TYPE_INTRODUCED_GEN,
	TYPE_NAMES,
	type TypeName,
	VERSION_TO_GENERATION,
} from "./constants";
import { bundledPack } from "./bundledPack";
import { findHoldableItem, hasHeldItems, holdableItem, holdableItems, holdableItemsIn } from "./holdableItems";
import { abilityName, findAbility } from "./abilityNames";
import { findMove, moveName } from "./moveNames";
import { itemKey, SHARED_ABILITY_KEYS } from "./nameKeys";
import { knownGeneration, knownPokemon } from "./pokemonNames";
import { typeChartEra, typeChartEras, typeMultiplier } from "./typeChart";

// Offline consistency between the hand-maintained generation-keyed tables in
// constants.ts (see the "Recipe: adding the next generation" in
// docs/multi-gen-expansion-plan.md). Checks the tables agree with GENERATIONS,
// not that the generated JSON is fresh against live PokeAPI — CI can't
// regenerate it. Several consumers fall back silently (`?? 0`, `?? false`,
// empty tab list), so a generation shipped without its tables would otherwise
// show wrong data instead of failing.

const GENERATION_IDS = new Set<number>(GENERATIONS.map((g) => g.id));
const lastDex = GENERATIONS[GENERATIONS.length - 1].end;

describe("GENERATIONS", () => {
	it("has contiguous, non-overlapping dex ranges starting at 1", () => {
		let expectedStart = 1;
		for (const gen of GENERATIONS) {
			expect(gen.start).toBe(expectedStart);
			expect(gen.end).toBeGreaterThanOrEqual(gen.start);
			expectedStart = gen.end + 1;
		}
	});
});

describe("per-generation move and flavor tabs", () => {
	// Gens 1-2 are absent on purpose: held-item/flavor/move data for them isn't
	// tracked by this app (see VERSION_TO_GENERATION in constants.ts).
	const tabbedGenerations = GENERATIONS.filter((g) => g.id >= 3);

	it("gives every generation >= 3 a non-empty move tab set", () => {
		for (const gen of tabbedGenerations) {
			expect(MOVE_VERSION_TABS_BY_GEN[gen.id]?.length ?? 0, `move tabs for gen ${gen.id}`).toBeGreaterThan(0);
		}
	});

	it("gives every generation >= 3 a non-empty flavor tab set", () => {
		for (const gen of tabbedGenerations) {
			expect(FLAVOR_TEXT_TABS_BY_GEN[gen.id]?.length ?? 0, `flavor tabs for gen ${gen.id}`).toBeGreaterThan(0);
		}
	});

	it("keys both tab tables only by real generations", () => {
		for (const key of [...Object.keys(MOVE_VERSION_TABS_BY_GEN), ...Object.keys(FLAVOR_TEXT_TABS_BY_GEN)]) {
			expect(GENERATION_IDS.has(Number(key)), `tab table key ${key}`).toBe(true);
		}
	});
});

describe("generated per-species arrays", () => {
	it("covers every dex number through the last generation", () => {
		expect(EVOLUTION_STAGES.length).toBe(lastDex + 1);
		expect(IS_FINAL_EVOLUTION_STAGE.length).toBe(lastDex + 1);
	});
});

describe("curated tables reference real generations", () => {
	it("keeps every FOSSIL_IDS id inside some generation's dex range", () => {
		for (const id of FOSSIL_IDS) {
			const inRange = GENERATIONS.some((g) => id >= g.start && id <= g.end);
			expect(inRange, `fossil id ${id}`).toBe(true);
		}
	});

	it("points every REGIONAL_FORMS entry at a real generation", () => {
		for (const [suffix, form] of Object.entries(REGIONAL_FORMS)) {
			expect(GENERATION_IDS.has(form.generationId), `regional form ${suffix}`).toBe(true);
		}
	});

	it("points every ENCOUNTER_LOCATIONS entry at a real generation", () => {
		for (const [name, locations] of Object.entries(ENCOUNTER_LOCATIONS)) {
			for (const location of locations) {
				expect(GENERATION_IDS.has(location.generationId), `encounter ${name}/${location.name}`).toBe(true);
			}
		}
	});

	it("points every VERSION_TO_GENERATION entry at a real generation", () => {
		for (const [version, generationId] of Object.entries(VERSION_TO_GENERATION)) {
			expect(GENERATION_IDS.has(generationId), `version ${version}`).toBe(true);
		}
	});
});

describe("type chart eras", () => {
	it("gives every generation exactly one era, in generation order", () => {
		expect(typeChartEras().flatMap((era) => era.generations)).toEqual(GENERATIONS.map((g) => g.id));
	});

	// The generator merges consecutive generations with equal charts rather
	// than assuming the boundaries; this pins what PokeAPI's past entries gave.
	it("splits into Gen 1, Gens 2-5 and Gens 6 onward", () => {
		expect(typeChartEras().map((era) => era.generations[0])).toEqual([1, 2, 6]);
	});

	it("lists exactly the types that exist in each era (15, 17, 18)", () => {
		expect(typeChartEras().map((era) => era.types.length)).toEqual([15, 17, 18]);
		for (const era of typeChartEras()) {
			for (const generation of era.generations) {
				const existing = TYPE_NAMES.filter((type) => (TYPE_INTRODUCED_GEN[type] ?? 1) <= generation);
				expect(era.types, `types of Gen ${generation}`).toEqual(existing);
			}
		}
	});

	it("names only the era's own types on both sides, never unknown, shadow or stellar", () => {
		for (const era of typeChartEras()) {
			const types: readonly string[] = era.types;
			for (const [attacking, row] of Object.entries(era.chart)) {
				expect(types.includes(attacking), `attacking ${attacking} in Gen ${era.generations[0]}`).toBe(true);
				for (const [defending, multiplier] of Object.entries(row)) {
					expect(types.includes(defending), `${attacking} -> ${defending} in Gen ${era.generations[0]}`).toBe(true);
					expect([0, 0.5, 2].includes(multiplier), `${attacking} -> ${defending} is ${multiplier}`).toBe(true);
				}
			}
		}
	});

	it("holds the known era changes", () => {
		const at = (generation: number, attacking: TypeName, defending: TypeName) => {
			const era = typeChartEra(generation);
			if (!era) throw new Error(`no era for Gen ${generation}`);
			return typeMultiplier(era, attacking, defending);
		};
		const has = (generation: number, type: TypeName) =>
			(typeChartEra(generation)?.types ?? []).includes(type);

		// Gen 1's chart, then Gen 2's correction.
		expect([at(1, "ghost", "psychic"), at(2, "ghost", "psychic")]).toEqual([0, 2]);
		expect([at(1, "bug", "poison"), at(2, "bug", "poison")]).toEqual([2, 0.5]);
		expect([at(1, "poison", "bug"), at(2, "poison", "bug")]).toEqual([2, 1]);
		expect([at(1, "ice", "fire"), at(2, "ice", "fire")]).toEqual([1, 0.5]);
		// Dark and Steel from Gen 2, Fairy from Gen 6.
		expect([has(1, "dark"), has(1, "steel"), has(2, "dark"), has(2, "steel")]).toEqual([false, false, true, true]);
		expect([has(5, "fairy"), has(6, "fairy")]).toEqual([false, true]);
		// Steel loses its Ghost and Dark resistances in Gen 6.
		expect([at(5, "ghost", "steel"), at(6, "ghost", "steel")]).toEqual([0.5, 1]);
		expect([at(5, "dark", "steel"), at(6, "dark", "steel")]).toEqual([0.5, 1]);
	});
});

describe("Pokémon names", () => {
	const entries = [...knownPokemon()];
	const species = entries.filter(([, { id }]) => id <= lastDex);
	const forms = entries.filter(([, { id }]) => id > lastDex);

	it("lists every dex number once, at its dex range's generation", () => {
		expect(species.map(([, { id }]) => id).sort((a, b) => a - b)).toEqual(Array.from({ length: lastDex }, (_, i) => i + 1));
		for (const [name, { id, generation }] of species) {
			const range = GENERATIONS.find((g) => id >= g.start && id <= g.end);
			expect(generation, `${name} (#${id})`).toBe(range?.id);
		}
	});

	it("lists only Regional forms beyond the dex, each at its form's own generation", () => {
		const suffixes = Object.keys(REGIONAL_FORMS).sort((a, b) => b.length - a.length);
		expect(forms.length).toBeGreaterThan(0);
		for (const [name, { id, generation }] of forms) {
			// PokeAPI's variety ids start at 10001.
			expect(id > 10000, `${name} id ${id}`).toBe(true);
			const suffix = suffixes.find((s) => name.endsWith(`-${s}`));
			expect(suffix, `${name} is not a Regional form`).toBeDefined();
			expect(GENERATION_IDS.has(generation), `${name} generation ${generation}`).toBe(true);
			expect(generation, name).toBe(suffix ? REGIONAL_FORMS[suffix].generationId : -1);
		}
		expect(new Set(forms.map(([, { id }]) => id)).size).toBe(forms.length);
	});

	it("keys by PokeAPI pokemon names, lower-case, so a note's member reads straight in", () => {
		for (const [name] of entries) expect(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name), name).toBe(true);
		expect(knownGeneration("rattata-alola")).toBe(7);
		expect(knownPokemon().get("deoxys-normal")?.id).toBe(386);
	});
});

describe("holdable items", () => {
	const entries = [...holdableItems()];

	it("dates every item to a real generation, from the first with held items", () => {
		expect(entries.length).toBeGreaterThan(0);
		for (const [name, entry] of entries) {
			const { generation, label, category, effect } = entry;
			expect(GENERATION_IDS.has(generation) && generation >= HELD_ITEMS_FROM_GEN, `${name} generation ${generation}`).toBe(true);
			expect(typeof label === "string" && label !== "", `${name} label`).toBe(true);
			expect(typeof category === "string" && category !== "", `${name} category`).toBe(true);
			expect(typeof effect === "string" && effect.trim() !== "", `${name} effect`).toBe(true);
		}
	});

	it("has held items from Gen 2, and none without a generation", () => {
		expect([null, 1, 2, 9].map(hasHeldItems)).toEqual([false, false, true, true]);
	});

	it("keys by PokeAPI item names, so a note's item reads straight in", () => {
		for (const [name] of entries) expect(/^[a-z0-9]+(-+[a-z0-9]+)*$/.test(name), name).toBe(true);
	});

	it("dates the known items: Leftovers from Gen 2, Choice Scarf from Gen 4, Covert Cloak from Gen 9", () => {
		expect(holdableItem("leftovers")?.generation).toBe(2);
		expect(holdableItem("choice-scarf")?.generation).toBe(4);
		expect(holdableItem("covert-cloak")?.generation).toBe(9);
		// A Legends: Z-A Mega Stone has no game indices: dated by hand.
		expect(holdableItem("clefablite")?.generation).toBe(9);
		const inGen4 = holdableItemsIn(4).map((i) => i.name);
		expect([inGen4.includes("choice-scarf"), inGen4.includes("covert-cloak")]).toEqual([true, false]);
		expect(holdableItemsIn(1)).toEqual([]);
	});

	it("keeps only the Z-Crystals' held copies, never their bag copies", () => {
		const crystals = entries.filter(([, item]) => item.category === "z-crystals").map(([name]) => name);
		expect(crystals.length).toBeGreaterThan(0);
		for (const name of crystals) expect(name.endsWith("-z--held"), name).toBe(true);
		expect(entries.filter(([name]) => name.endsWith("--bag")).map(([name]) => name)).toEqual([]);
	});

	it("gives no two items one key, so an item written as the game prints it finds one item", () => {
		const owners = new Map<string, string>();
		for (const [name, { label }] of entries) {
			for (const key of new Set([itemKey(name), itemKey(label)])) {
				expect(owners.get(key) ?? name, `${key}: ${name} and ${owners.get(key)}`).toBe(name);
				owners.set(key, name);
			}
		}
		expect(["Normalium Z", "normalium-z", "King’s Rock", "kings-rock", "Leek", "Exp. Share"].map((w) => findHoldableItem(w)?.name)).toEqual([
			"normalium-z--held", "normalium-z--held", "kings-rock", "kings-rock", "stick", "exp-share",
		]);
		expect(findHoldableItem("potion")).toBe(null);
	});

	it("holds the items outside the kept categories that are held all the same", () => {
		expect(holdableItem("red-orb")?.generation).toBe(6);
		expect(holdableItem("berry-juice")?.generation).toBe(2);
		expect(holdableItem("griseous-core")?.generation).toBe(9);
	});

	it("falls back to flavor text where PokeAPI has no effect entry", () => {
		expect(holdableItem("covert-cloak")?.effect).toMatch(/^An item to be held by a Pokémon/);
	});
});

describe("move names", () => {
	const entries = bundledPack.records("moves").map(({ name, label, oldNames = [] }): [string, string[]] => [name, [label, ...oldNames]]);

	it("gives every move an English name, then any old names", () => {
		// 884 as of 2026-12-16: a big drop means a bad pack build.
		expect(entries.length).toBeGreaterThan(800);
		for (const [name, entry] of entries) {
			for (const text of entry) expect(typeof text === "string" && text.trim() !== "", `${name}: ${String(text)}`).toBe(true);
		}
	});

	it("keys by PokeAPI move names, never a Z-move copy or a shadow move", () => {
		for (const [name] of entries) expect(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name), name).toBe(true);
		expect(entries.filter(([name]) => name.startsWith("shadow-")).map(([name]) => name)).toEqual(["shadow-ball", "shadow-bone", "shadow-claw", "shadow-force", "shadow-punch", "shadow-sneak"]);
		// Kept however few Pokémon learn them (none, for Struggle and the Max and
		// signature Z-moves), so a real move reads as "can't learn", never a typo.
		expect(["struggle", "max-flare", "catastropika", "10-000-000-volt-thunderbolt"].filter((name) => moveName(name) === null)).toEqual([]);
	});

	it("gives no two moves one key, so a move written any way finds one move", () => {
		const owners = new Map<string, string>();
		for (const [name, written] of entries) {
			for (const key of new Set([name, ...written].map(itemKey))) {
				expect(owners.get(key) ?? name, `${key}: ${name} and ${owners.get(key)}`).toBe(name);
				owners.set(key, name);
			}
		}
	});

	it("finds a move by its PokeAPI name, its English name in any spelling, or an old name", () => {
		const found = (written: string) => findMove(written)?.name ?? null;
		expect(["Vise Grip", "Hi Jump Kick", "SolarBeam", "King's Shield", "Thunder Bolt", "u-turn", "Faint Attack", "SmellingSalt"].map(found)).toEqual([
			"vice-grip", "high-jump-kick", "solar-beam", "kings-shield", "thunderbolt", "u-turn", "feint-attack", "smelling-salts",
		]);
		expect([findMove("kings-shield")?.label, findMove("Hi Jump Kick")?.label]).toEqual(["King’s Shield", "High Jump Kick"]);
		// A Z-move copy, a generic Z-move's name and a shadow move: none is a move a member can have.
		expect(["breakneck-blitz--physical", "Breakneck Blitz", "shadow-rush", "Thunderbolx"].map(found)).toEqual([null, null, null, null]);
	});
});

describe("ability names", () => {
	const entries = bundledPack.records("abilities").map(({ name, label }): [string, string[]] => [name, [label]]);

	it("gives every ability one English name", () => {
		// 315 as of 2026-12-16: a big drop means a bad pack build.
		expect(entries.length).toBeGreaterThan(300);
		for (const [name, entry] of entries) {
			for (const text of entry) expect(typeof text === "string" && text.trim() !== "", `${name}: ${String(text)}`).toBe(true);
		}
	});

	it("keys by PokeAPI names of main-series abilities only", () => {
		for (const [name] of entries) expect(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name), name).toBe(true);
		// Embody Aspect is kept however few species list it, so a real ability
		// never reads as a typo.
		expect(["embody-aspect", "thick-fat", "as-one-glastrier", "as-one-spectrier"].every((name) => abilityName(name) !== null)).toBe(true);
	});

	it("gives no two abilities one key but As One's", () => {
		const owners = new Map<string, string[]>();
		for (const [name, written] of entries) {
			for (const key of new Set([name, ...written].map(itemKey))) owners.set(key, [...(owners.get(key) ?? []), name]);
		}
		const shared = Object.fromEntries([...owners].filter(([, names]) => names.length > 1));
		expect(shared).toEqual(SHARED_ABILITY_KEYS);
	});

	it("finds an ability by its PokeAPI name or its English name in any spelling, never a bare As One", () => {
		const found = (written: string) => findAbility(written)?.name ?? null;
		expect(["Thick-Fat", "Thick Fat", "thickfat", "thick-fat", "Compoundeyes", "as-one-glastrier", "As One Spectrier"].map(found)).toEqual([
			"thick-fat", "thick-fat", "thick-fat", "thick-fat", "compound-eyes", "as-one-glastrier", "as-one-spectrier",
		]);
		expect(findAbility("Thick-Fat")?.label).toBe("Thick Fat");
		expect(["As One", "as-one", "asone", "Statik"].map(found)).toEqual([null, null, null, null]);
	});
});
