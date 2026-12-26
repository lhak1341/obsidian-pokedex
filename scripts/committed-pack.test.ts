// The pack as committed (src/data/pack/): whole, readable and built by the
// code in this tree. Fails after an edit to the builder or a module it
// imports until `bun run build:pack` is run again.
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLAVOR_TEXT_TABS_BY_GEN, GENERATIONS, HELD_ITEMS_FROM_GEN, MOVE_VERSION_GROUPS, REGIONAL_FORMS, TYPE_INTRODUCED_GEN, TYPE_NAMES } from "../src/data/constants";
import { type CompressedPack, DataPack } from "../src/data/DataPack";
import { SHARED_ABILITY_KEYS } from "../src/data/nameKeys";
import { PACK_PARTS, type PackChainNode, type PackInfo, type PackMove, type PackParts, type PackRow } from "../src/data/packParts";
import { compressPart } from "./compress-pack";
import { sharedKeys } from "./named-records";
import { parsePart } from "./pack-builder";
import { packFingerprint, packSources } from "./pack-fingerprint";
import { ALTERNATE_FORMS, DEFAULT_FORM_LABELS } from "./alternate-forms";
import { API_DATA_COMMIT, API_DATA_DATE } from "./pack-source";

const packFile = (name: string) => readFileSync(new URL(`../src/data/pack/${name}`, import.meta.url), "utf8");
const info = JSON.parse(packFile("pack.json")) as PackInfo;
const { rows, rowlessForms, encounters, learnsets, flavorTexts, chains, forms, moves, abilities, items, typeChart } = Object.fromEntries(
	PACK_PARTS.map((part) => [part, parsePart(packFile(`${part}.jsonl`))]),
) as unknown as PackParts;

const rowNames = rows.map((r) => r.pokemonName);
// Every Pokémon with a detail screen: the rows, then the forms without one.
const screens = [...rows, ...rowlessForms];
const screenNames = screens.map((r) => r.pokemonName);
const generationIds = new Set<number>(GENERATIONS.map((g) => g.id));
const namesOf = (records: readonly { name: string }[]) => new Set(records.map((r) => r.name));
// The names `used` that `known` lacks, each once.
const unknown = (used: Iterable<string>, known: ReadonlySet<string>) => [...new Set(used)].filter((name) => !known.has(name));

function only<T>(records: readonly T[], matches: (record: T) => boolean): T {
	const found = records.filter(matches);
	if (found.length !== 1) throw new Error(`${found.length} records, not 1`);
	return found[0];
}

const chainNodes = (node: PackChainNode): PackChainNode[] => [node, ...(node.children ?? []).flatMap(chainNodes)];
const learned = (name: string, versionGroup: string, method: string): PackMove[] =>
	learnsets.find(([n, group]) => n === name && group === versionGroup)?.[2][method] ?? [];

function row(name: string): PackRow {
	const found = rows.find((r) => r.pokemonName === name);
	if (!found) throw new Error(`no row for ${name}`);
	return found;
}

const places = (name: string, generationId: number, region: string) =>
	encounters.find(([n, g, r]) => n === name && g === generationId && r === region)?.[3] ?? [];

describe("the committed Data pack", () => {
	it("was built by this tree's builder: if not, run `bun run build:pack`", async () => {
		expect([info.commit, info.date, info.fingerprint]).toEqual([API_DATA_COMMIT, API_DATA_DATE, await packFingerprint()]);
	});

	it("is fingerprinted over the builder, the commit and the plugin modules it imports", async () => {
		const sources = await packSources();
		const expected = ["scripts/build-pack.ts", "scripts/pack-builder.ts", "scripts/pack-source.ts", "scripts/held-items.ts", "src/data/constants.ts", "scripts/normalize.ts"];
		expect(expected.filter((path) => !sources.includes(path))).toEqual([]);
	});

	it("reads the same, in every part, once compressed into main.js", () => {
		const compressed = Object.fromEntries(PACK_PARTS.map((part) => [part, compressPart(packFile(`${part}.jsonl`))])) as CompressedPack;
		const pack = new DataPack(compressed, {});
		for (const part of PACK_PARTS) expect(pack.records(part)).toEqual(parsePart(packFile(`${part}.jsonl`)));
		// Read by name, which finds only records that stand together.
		for (const part of ["learnsets", "flavorTexts"] as const) {
			expect(screenNames.flatMap((name): unknown[] => pack.recordsNamed(part, name)), part).toEqual(pack.records(part));
		}
		// Compressing every part and finding every Pokémon by name takes about 5 s,
		// vitest's default limit.
	}, 60_000);

	it("lists its rows by dex number, a form after its base Pokémon", () => {
		const inOrder = [...rows].sort((a, b) => a.dexNumber - b.dexNumber || a.id - b.id);
		expect(rowNames).toEqual(inOrder.map((r) => r.pokemonName));
	});

	it("has a row for every dex number, all 57 regional forms and all 55 alternate forms, each name and id once", () => {
		const lastDex = GENERATIONS[GENERATIONS.length - 1].end;
		expect(rows.filter((r) => r.id <= lastDex).map((r) => r.id)).toEqual(Array.from({ length: lastDex }, (_, i) => i + 1));
		expect(rows.length).toBe(1137);
		const alternate = Object.keys(ALTERNATE_FORMS);
		expect([alternate.length, unknown(alternate, new Set(rowNames))]).toEqual([55, []]);
		expect(new Set(rows.map((r) => r.pokemonName)).size).toBe(rows.length);
		expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
	});

	it("gives every encounter record a row, a real generation and at least one place, once", () => {
		// 2,850 as of 2026-12-13: a big drop means a bad build.
		expect(encounters.length).toBeGreaterThan(2800);
		const names = new Set(rowNames);
		expect(encounters.filter(([name, generation, , at]) => !names.has(name) || !generationIds.has(generation) || at.length === 0)).toEqual([]);
		expect(new Set(encounters.map(([name, generation, region]) => `${name}|${generation}|${region}`)).size).toBe(encounters.length);
	});

	it("holds known facts about rows", () => {
		expect(row("bulbasaur").typesAllGens.current).toEqual(["grass", "poison"]);
		expect(row("clefable").typesAllGens).toEqual({ current: ["fairy"], past: [{ throughGen: 5, types: ["normal"] }] });
		expect([row("rattata-alola").dexNumber, row("rattata-alola").generationId]).toEqual([19, 7]);
		expect([row("farfetchd").isFinalStage, row("farfetchd-galar").isFinalStage]).toEqual([true, false]);
		expect([row("eevee").evolutionStages, row("charmander").evolutionStages, row("tauros").evolutionStages]).toEqual([1, 2, 0]);
		// PokeAPI puts Manaphy under Phione, which it breeds and which never evolves.
		expect(["phione", "manaphy"].map((name) => [row(name).evolutionStages, row(name).isFinalStage])).toEqual([[0, true], [0, true]]);
		// PokeAPI's past EV yield for it is wrong (WRONG_PAST_EV_YIELDS).
		expect(row("raichu").evYieldAllGens.past).toEqual([]);
	});

	it("holds known facts about capture places", () => {
		expect(places("jynx", 3, "kanto")).toContainEqual(["cerulean-city-area", "trade", "poliwhirl"]);
		// No "hoenn-" in its name: the region comes from PokeAPI's location.
		expect(places("sandshrew", 3, "hoenn").some((p) => typeof p === "string" && p.startsWith("mirage-tower"))).toBe(true);
	});

	it("gives every detail screen one record of Pokédex texts and of forms, in the rows' order", () => {
		expect(flavorTexts.map(([name]) => name)).toEqual(screenNames);
		expect(forms.map((f) => f.pokemonName)).toEqual(screenNames);
	});

	it("gives every detail screen a learnset, each game of a move tab, each once", () => {
		// 9,121 as of 2026-12-13: a big drop means a bad build.
		expect(learnsets.length).toBeGreaterThan(9000);
		expect(new Set(learnsets.map(([name]) => name))).toEqual(new Set(screenNames));
		expect(new Set(learnsets.map(([, group]) => group))).toEqual(new Set(MOVE_VERSION_GROUPS));
		expect(new Set(learnsets.map(([name, group]) => `${name}|${group}`)).size).toBe(learnsets.length);
	});

	it("keys Pokédex texts by flavor text tab, every tab used and none empty", () => {
		const tabs = Object.values(FLAVOR_TEXT_TABS_BY_GEN).flat().map((tab) => tab.key);
		expect(new Set(flavorTexts.flatMap(([, texts]) => Object.keys(texts)))).toEqual(new Set(tabs));
		expect(flavorTexts.filter(([, texts]) => Object.values(texts).some((text) => text.trim() === ""))).toEqual([]);
	});

	it("shows every detail screen exactly one evolution chain, its Pokémon a member of it", () => {
		expect(chains.flatMap(([usedBy]) => usedBy).sort((a, b) => a - b)).toEqual(screens.map((r) => r.id).sort((a, b) => a - b));
		const outside = chains.flatMap(([usedBy, chain]) => {
			const members = new Set(chainNodes(chain).map((node) => node.id));
			return usedBy.filter((id) => !members.has(id));
		});
		expect(outside).toEqual([]);
	});

	it("has a detail screen for every chain member: two are forms without a row", () => {
		const withRow = new Set(rows.map((r) => r.id));
		const members = new Set(chains.flatMap(([, chain]) => chainNodes(chain).map((node) => node.id)));
		const rowless = [...members].filter((id) => !withRow.has(id)).sort((a, b) => a - b);
		expect(rowlessForms.map((r) => r.id)).toEqual(rowless);
		expect(rowlessForms.map((r) => [r.pokemonName, r.formLabel])).toEqual([
			["dudunsparce-three-segment", "three segment"],
			["maushold-family-of-three", "family of three"],
		]);
	});

	it("names moves, abilities and items so that no two share a key, but As One's pair", () => {
		expect(sharedKeys(moves.map((m) => [m.name, [m.label, ...(m.oldNames ?? [])]]))).toEqual([]);
		expect(sharedKeys(abilities.map((a) => [a.name, [a.label]]), SHARED_ABILITY_KEYS)).toEqual([]);
		expect(sharedKeys(items.map((i) => [i.name, [i.label]]))).toEqual([]);
	});

	it("has a record for every move, ability and item a Pokémon has", () => {
		const taught = learnsets.flatMap(([, , methods]) => Object.values(methods).flat().map((m) => (typeof m === "string" ? m : m[1])));
		expect(unknown(taught, namesOf(moves))).toEqual([]);
		const had = [...screens, ...forms.flatMap((f) => f.megaForms)].flatMap(({ abilitiesAllGens: { current, past } }) =>
			[...current, ...past.flatMap((p) => p.slots)].flatMap((a) => a.name ?? []),
		);
		expect(unknown(had, namesOf(abilities))).toEqual([]);
		expect(unknown(screens.flatMap((r) => r.heldItemsAllGens.map((i) => i.name)), namesOf(items))).toEqual([]);
	});

	it("dates every item a Team member can hold to a generation with held items, with an effect", () => {
		const holdable = items.flatMap((i) => i.holdable ?? []);
		// 388 as of 2026-12-13.
		expect(holdable.length).toBeGreaterThan(380);
		expect(holdable.filter((h) => !generationIds.has(h.generation) || h.generation < HELD_ITEMS_FROM_GEN || h.effect === "" || h.category === "")).toEqual([]);
	});

	it("has a type chart for every generation, with exactly the types it has", () => {
		expect(typeChart.flatMap((era) => era.generations)).toEqual(GENERATIONS.map((g) => g.id));
		for (const { generations, types } of typeChart) {
			for (const id of generations) expect(types).toEqual(TYPE_NAMES.filter((type) => (TYPE_INTRODUCED_GEN[type] ?? 1) <= id));
		}
	});

	it("labels only regional forms, alternate forms and the default forms beside those, by the hand-kept tables", () => {
		const regional = new Map(Object.values(REGIONAL_FORMS).map((form) => [form.label, form.generationId]));
		const wrong = rows.filter((r) => {
			if (r.pokemonName in ALTERNATE_FORMS) {
				const { label, generationId } = ALTERNATE_FORMS[r.pokemonName];
				return r.id === r.dexNumber || r.formLabel !== label || r.generationId !== generationId;
			}
			if (r.id === r.dexNumber) return r.formLabel !== (DEFAULT_FORM_LABELS[r.pokemonName] ?? null);
			return r.formLabel === null || regional.get(r.formLabel) !== r.generationId;
		});
		expect(wrong.map((r) => r.pokemonName)).toEqual([]);
	});

	it("names a default form only beside an alternate form's row, and no two rows alike", () => {
		const withAlternate = new Set(rows.filter((r) => r.pokemonName in ALTERNATE_FORMS).map((r) => r.dexNumber));
		expect(Object.keys(DEFAULT_FORM_LABELS).filter((name) => !withAlternate.has(row(name).dexNumber))).toEqual([]);
		expect(new Set(rows.map((r) => `${r.formLabel ?? ""} ${r.name}`)).size).toBe(rows.length);
	});

	it("names every chain member as its row is, but for case", () => {
		const labels = new Map(rows.map((r) => [r.id, r.formLabel?.toLowerCase() ?? null]));
		// Beside a form without a row, a card needs a label its row does without.
		const besideRowless = new Set(rowlessForms.map((r) => r.dexNumber));
		const wrong = chains.flatMap(([, chain]) => chainNodes(chain)).filter((node) => !besideRowless.has(node.dexNumber) && (node.formLabel?.toLowerCase() ?? null) !== labels.get(node.id));
		expect([...new Set(wrong.map((node) => `${node.formLabel ?? ""} ${node.name}`))]).toEqual([]);
	});

	it("holds known facts about alternate forms", () => {
		const facts = (name: string) => [row(name).formLabel, row(name).generationId, row(name).typesAllGens.current, row(name).statsAllGens.current.speed];
		expect(facts("lycanroc-midnight")).toEqual(["Midnight", 7, ["rock"], 82]);
		expect(facts("deoxys-attack")).toEqual(["Attack", 3, ["psychic"], 150]);
		expect(facts("rotom-wash")).toEqual(["Wash", 4, ["electric", "water"], 86]);
		expect(facts("ursaluna-bloodmoon")).toEqual(["Bloodmoon", 9, ["ground", "normal"], 52]);
		expect([row("lycanroc-midday").formLabel, row("rotom").formLabel]).toEqual(["Midday", null]);
		// Nothing evolves into Bloodmoon Ursaluna, though Ursaring does into Ursaluna.
		expect(only(chains, ([usedBy]) => usedBy.includes(10272))).toEqual([[10272], { id: 10272, dexNumber: 901, name: "ursaluna", formLabel: "Bloodmoon" }]);
		const [, pumpkaboo] = only(chains, ([usedBy]) => usedBy.includes(10027));
		expect(chainNodes(pumpkaboo).map((node) => [node.id, node.formLabel])).toEqual([[10027, "Small"], [10030, "Small"]]);
		// One line, whichever of its two it is seen from.
		expect(only(chains, ([usedBy]) => usedBy.includes(10030))[0]).toEqual([10027, 10030]);
	});

	it("counts an evolution gate on a form with a row, and leaves one on a form without a row open", () => {
		// Each line's members, under the ids that show it.
		const line = (id: number) => {
			const [usedBy, chain] = only(chains, ([ids]) => ids.includes(id));
			return [usedBy, chainNodes(chain).map((node) => node.id)];
		};
		expect(line(550)).toEqual([[550], [550]]);
		expect([row("basculin-red-striped").evolutionStages, row("basculin-red-striped").isFinalStage]).toEqual([0, true]);
		// White-Striped Basculin's, into Male and Female Basculegion.
		expect(line(902)).toEqual([[902, 10247, 10248], [10247, 902, 10248]]);
		expect([row("basculin-white-striped").evolutionStages, row("basculin-white-striped").isFinalStage]).toEqual([1, false]);
		// Average Pumpkaboo and Gourgeist.
		expect(line(710)).toEqual([[710, 711], [710, 711]]);
		// Dusk Lycanroc's gate is Own Tempo Rockruff, Florges' are Floette's colours.
		expect(line(744)[1]).toEqual([744, 745, 10126, 10152]);
		expect(line(670)).toEqual([[669, 670, 671], [669, 670, 671]]);
	});

	it("gives a Mega to the rows it belongs to, whose HP it keeps but for Zygarde's (Complete's)", () => {
		const megas = (name: string) => only(forms, (f) => f.pokemonName === name).megaForms.map((m) => [m.key, m.id, m.statsAllGens.current.hp]);
		const names = ["floette", "floette-eternal", "zygarde-50", "zygarde-10"];
		expect(names.map(megas)).toEqual([[], [["floette-mega", 10296, 74]], [["zygarde-mega", 10301, 216]], [["zygarde-mega", 10301, 216]]]);
		expect(names.map((name) => row(name).canMegaEvolve)).toEqual([false, true, true, true]);
		expect(row("floette-eternal").statsAllGens.current.hp).toBe(74);
	});

	it("holds known facts about learnsets, texts, chains and forms", () => {
		expect(learned("bulbasaur", "emerald", "level-up")).toContainEqual([7, "leech-seed"]);
		expect(learned("pikachu", "emerald", "machine")).toContain("thunderbolt");
		const [, rattata] = only(flavorTexts, ([name]) => name === "rattata");
		const [, alolan] = only(flavorTexts, ([name]) => name === "rattata-alola");
		// PokeAPI has the Alolan form's own Sun/Moon entry; FireRed has only Kanto's.
		expect([alolan["sun-moon"] === rattata["sun-moon"], alolan.firered === rattata.firered]).toEqual([false, true]);
		const [, lycanroc] = only(chains, ([usedBy]) => usedBy.includes(745));
		expect((lycanroc.children ?? []).map((node) => node.formLabel)).toEqual(["midday", "midnight", "dusk"]);
		// Every Lycanroc shows the one chain.
		expect(only(chains, ([usedBy]) => usedBy.includes(10126))[0]).toEqual([744, 745, 10126, 10152]);
		const charizard = only(forms, (f) => f.pokemonName === "charizard");
		expect(charizard.megaForms.map((f) => [f.key, f.typesAllGens.current])).toEqual([
			["charizard-mega-x", ["fire", "dragon"]],
			["charizard-mega-y", ["fire", "flying"]],
		]);
		expect(charizard.gigantamaxForms.map((f) => f.key)).toEqual(["charizard-gmax"]);
	});

	it("holds known facts about moves, abilities and items", () => {
		const highJumpKick = only(moves, (m) => m.name === "high-jump-kick");
		expect([highJumpKick.label, highJumpKick.oldNames]).toEqual(["High Jump Kick", ["Hi Jump Kick"]]);
		expect(only(moves, (m) => m.name === "bite").pastValues).toContainEqual({ versionGroup: "gold-silver", type: "normal", power: null, accuracy: null, pp: null });
		expect(only(abilities, (a) => a.name === "levitate").label).toBe("Levitate");
		// Text only the Team screen has: PokeAPI has no effect entry for it.
		const cloak = only(items, (i) => i.name === "covert-cloak");
		expect([cloak.description, cloak.holdable?.generation, cloak.holdable?.effect.startsWith("An item to be held")]).toEqual([null, 9, true]);
		// 88 as of 2026-12-13.
		expect(items.filter((i) => i.holdable && i.holdable.effect !== i.description).length).toBeGreaterThan(80);
	});

	it("lists the images PokeAPI lacks: two Megas' shiny artwork, and the Partner forms' shiny and HOME ones", () => {
		const artwork = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork";
		const partner = (id: number) => ({
			[`images/${id}-shiny-artwork.png`]: null,
			[`images/${id}-home.png`]: `${artwork}/${id}.png`,
			[`images/${id}-shiny-home.png`]: null,
		});
		expect(info.imageExceptions).toEqual({
			...partner(10158),
			...partner(10159),
			"images/garchomp-mega-z-shiny-artwork.png": null,
			"images/tatsugiri-curly-mega-shiny-artwork.png": null,
		});
	});
});
