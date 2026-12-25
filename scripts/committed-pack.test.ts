// The pack as committed (src/data/pack/): whole, readable and built by the
// code in this tree. Fails after an edit to the builder or a module it
// imports until `bun run build:pack` is run again.
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GENERATIONS } from "../src/data/constants";
import type { PackEncounters, PackInfo, PackRow } from "../src/data/packParts";
import { parsePart } from "./pack-builder";
import { packFingerprint, packSources } from "./pack-fingerprint";
import { API_DATA_COMMIT, API_DATA_DATE } from "./pack-source";

const packFile = (name: string) => readFileSync(new URL(`../src/data/pack/${name}`, import.meta.url), "utf8");
const rows = parsePart<PackRow>(packFile("rows.jsonl"));
const encounters = parsePart<PackEncounters>(packFile("encounters.jsonl"));

function row(name: string): PackRow {
	const found = rows.find((r) => r.pokemonName === name);
	if (!found) throw new Error(`no row for ${name}`);
	return found;
}

const places = (name: string, generationId: number, region: string) =>
	encounters.find(([n, g, r]) => n === name && g === generationId && r === region)?.[3] ?? [];

describe("the committed Data pack", () => {
	it("was built by this tree's builder: if not, run `bun run build:pack`", async () => {
		const info = JSON.parse(packFile("pack.json")) as PackInfo;
		expect(info).toEqual({ commit: API_DATA_COMMIT, date: API_DATA_DATE, fingerprint: await packFingerprint() });
	});

	it("is fingerprinted over the builder, the commit and the plugin modules it imports", async () => {
		const sources = await packSources();
		const expected = ["scripts/build-pack.ts", "scripts/pack-builder.ts", "scripts/pack-source.ts", "src/data/constants.ts", "src/data/normalize.ts"];
		expect(expected.filter((path) => !sources.includes(path))).toEqual([]);
	});

	it("has a row for every dex number and all 57 regional forms, each name and id once", () => {
		const lastDex = GENERATIONS[GENERATIONS.length - 1].end;
		expect(rows.filter((r) => r.formLabel === null).map((r) => r.id)).toEqual(Array.from({ length: lastDex }, (_, i) => i + 1));
		expect(rows.length).toBe(1082);
		expect(new Set(rows.map((r) => r.pokemonName)).size).toBe(rows.length);
		expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
	});

	it("gives every encounter record a row, a real generation and at least one place, once", () => {
		// 2,850 as of 2026-12-13: a big drop means a bad build.
		expect(encounters.length).toBeGreaterThan(2800);
		const names = new Set(rows.map((r) => r.pokemonName));
		const generations = new Set<number>(GENERATIONS.map((g) => g.id));
		expect(encounters.filter(([name, generation, , at]) => !names.has(name) || !generations.has(generation) || at.length === 0)).toEqual([]);
		expect(new Set(encounters.map(([name, generation, region]) => `${name}|${generation}|${region}`)).size).toBe(encounters.length);
	});

	it("holds known facts about rows", () => {
		expect(row("bulbasaur").typesAllGens.current).toEqual(["grass", "poison"]);
		expect(row("clefable").typesAllGens).toEqual({ current: ["fairy"], past: [{ throughGen: 5, types: ["normal"] }] });
		expect([row("rattata-alola").dexNumber, row("rattata-alola").generationId]).toEqual([19, 7]);
		expect([row("farfetchd").isFinalStage, row("farfetchd-galar").isFinalStage]).toEqual([true, false]);
		expect([row("eevee").evolutionStages, row("charmander").evolutionStages, row("tauros").evolutionStages]).toEqual([1, 2, 0]);
		// PokeAPI's past EV yield for it is wrong (WRONG_PAST_EV_YIELDS).
		expect(row("raichu").evYieldAllGens.past).toEqual([]);
	});

	it("holds known facts about capture places", () => {
		expect(places("jynx", 3, "kanto")).toContainEqual(["cerulean-city-area", "trade", "poliwhirl"]);
		// No "hoenn-" in its name: the region comes from PokeAPI's location.
		expect(places("sandshrew", 3, "hoenn").some((p) => typeof p === "string" && p.startsWith("mirage-tower"))).toBe(true);
	});
});
