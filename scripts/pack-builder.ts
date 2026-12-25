// Builds the Data pack (CONTEXT.md): PokeAPI records and the current pack in,
// new parts and a summary out, or a refusal. No I/O: build-pack.ts downloads,
// reads and writes.

import { GENERATIONS } from "../src/data/constants";
import {
	canonicalizeEvolutionChain,
	deriveRegionalForms,
	evolutionFamilyDepth,
	evolutionReachByForm,
	idFromUrl,
	toStoredPokemon,
	toTableRow,
} from "../src/data/normalize";
import type { CapturePlace, PackEncounters, PackParts, PackPlace, PackRow } from "../src/data/packParts";
import type { NamedApiResource, RawEvolutionChain, RawEvolutionChainLink, RawPokemon, RawSpecies } from "../src/data/types";
import { capturePlaces, regionsByArea, type RawEncounter, type RawLocation } from "./capture-places";

// A PokeAPI record by its path below /api/v2/ ("pokemon/1/encounters"), or
// undefined when there is no file for it.
export type ReadRecord = (path: string) => unknown;

export interface PartSummary {
	part: keyof PackParts;
	total: number;
	added: string[];
	removed: string[];
	// "{record}: {what changed}"
	changed: string[];
}

export type BuildResult =
	| { ok: true; parts: PackParts; summary: PartSummary[] }
	// `missing` are the record paths the build needed and didn't get. Some are
	// only known once others are read (a species names its forms), so a build
	// with those added can name more.
	| { ok: false; missing: string[]; disappeared: string[] };

export function buildPack(
	read: ReadRecord,
	current: PackParts | null,
	{ allowRemovals }: { allowRemovals: boolean },
): BuildResult {
	const missing = new Set<string>();
	const need = <T>(path: string): T | undefined => {
		const record = read(path);
		if (record === undefined) missing.add(path);
		return record as T | undefined;
	};
	// A list without `results` throws rather than reading as an empty one.
	const list = (path: string): NamedApiResource[] => {
		const record = need<{ results: NamedApiResource[] }>(path);
		return record ? [...record.results] : [];
	};
	const chains = new Map<number, RawEvolutionChainLink | undefined>();
	const chainOf = (id: number) => {
		if (!chains.has(id)) {
			const raw = need<RawEvolutionChain>(`evolution-chain/${id}`);
			chains.set(id, raw && canonicalizeEvolutionChain(raw).chain);
		}
		return chains.get(id);
	};

	const lastDex = GENERATIONS[GENERATIONS.length - 1].end;
	const locations = list("location").map((l) => need<RawLocation>(`location/${idFromUrl(l.url)}`));
	const regions = regionsByArea(locations.filter((l) => l !== undefined));

	const rows: PackRow[] = [];
	const encounters: PackEncounters[] = [];
	const dexIds = list("pokemon-species").map((s) => idFromUrl(s.url)).filter((id) => id >= 1 && id <= lastDex);
	for (const id of dexIds.sort((a, b) => a - b)) {
		const species = need<RawSpecies>(`pokemon-species/${id}`);
		const base = need<RawPokemon>(`pokemon/${id}`);
		// Base Pokémon only, as the table it replaces: a regional form's row has
		// no capture places.
		const places = need<RawEncounter[]>(`pokemon/${id}/encounters`);
		if (base && places) encounters.push(...groupPlaces(base.name, capturePlaces(places, regions)));
		if (!species) continue;
		const chain = chainOf(idFromUrl(species.evolution_chain.url));
		const formIds = deriveRegionalForms(species).map((f) => f.id).sort((a, b) => a - b);
		for (const pokemon of [base, ...formIds.map((form) => need<RawPokemon>(`pokemon/${form}`))]) {
			if (pokemon && chain) rows.push(toPackRow(pokemon, species, chain));
		}
	}
	if (missing.size > 0) return { ok: false, missing: [...missing], disappeared: [] };

	const kept = new Set(rows.map((r) => r.pokemonName));
	const disappeared = (current?.rows ?? []).map((r) => r.pokemonName).filter((name) => !kept.has(name));
	if (disappeared.length > 0 && !allowRemovals) return { ok: false, missing: [], disappeared };

	return {
		ok: true,
		parts: { rows, encounters },
		summary: [
			summarize("rows", current?.rows ?? [], rows, (r) => r.pokemonName, changedFields),
			summarize("encounters", current?.encounters ?? [], encounters, encountersKey, changedPlaces),
		],
	};
}

// The evolution values come from the chain itself: toTableRow reads them, and
// the capture places, from the tables the plugin still ships.
function toPackRow(raw: RawPokemon, species: RawSpecies, chain: RawEvolutionChainLink): PackRow {
	const { encounterLocationsAllGens: _fromTable, ...row } = toTableRow(toStoredPokemon(raw), species);
	return { ...row, ...evolutionStage(chain, species.name, raw.name) };
}

// CONTEXT.md "Evolution stage": the row's own form where the chain tells its
// forms apart, else the species'.
function evolutionStage(
	chain: RawEvolutionChainLink,
	speciesName: string,
	pokemonName: string,
): Pick<PackRow, "evolutionStages" | "isFinalStage"> {
	const own = evolutionReachByForm(chain).find((reach) => reach.varietyName === pokemonName);
	if (own) return { evolutionStages: own.evolutionStages, isFinalStage: own.isFinalStage };
	const link = findSpecies(chain, speciesName);
	if (!link) throw new Error(`${speciesName} is not in its own evolution chain`);
	return { evolutionStages: evolutionFamilyDepth(chain), isFinalStage: link.evolves_to.length === 0 };
}

function findSpecies(link: RawEvolutionChainLink, name: string): RawEvolutionChainLink | undefined {
	if (link.species.name === name) return link;
	for (const child of link.evolves_to) {
		const found = findSpecies(child, name);
		if (found) return found;
	}
	return undefined;
}

function toPackPlace({ name, method, tradeFor }: CapturePlace): PackPlace {
	if (method === null) return name;
	return tradeFor === null ? [name, method] : [name, method, tradeFor];
}

function groupPlaces(pokemonName: string, places: CapturePlace[]): PackEncounters[] {
	const groups = new Map<string, PackEncounters>();
	for (const place of places) {
		const { generationId, region } = place;
		const key = `${generationId}:${region}`;
		const group: PackEncounters = groups.get(key) ?? [pokemonName, generationId, region, []];
		groups.set(key, group);
		group[3].push(toPackPlace(place));
	}
	return [...groups.values()];
}

function summarize<T>(
	part: keyof PackParts,
	before: T[],
	after: T[],
	keyOf: (record: T) => string,
	describe: (before: T, after: T) => string,
): PartSummary {
	const old = new Map(before.map((record) => [keyOf(record), record]));
	const summary: PartSummary = { part, total: after.length, added: [], removed: [], changed: [] };
	for (const record of after) {
		const key = keyOf(record);
		const was = old.get(key);
		old.delete(key);
		if (was === undefined) summary.added.push(key);
		else if (JSON.stringify(was) !== JSON.stringify(record)) summary.changed.push(`${key}: ${describe(was, record)}`);
	}
	summary.removed.push(...old.keys());
	return summary;
}

const encountersKey = ([name, generation, region]: PackEncounters) => `${name}, Gen ${generation}, ${region ?? "no region"}`;

function changedFields(before: PackRow, after: PackRow): string {
	const text = (row: PackRow, key: string) => JSON.stringify(row[key as keyof PackRow]);
	return [...new Set([...Object.keys(before), ...Object.keys(after)])]
		.filter((key) => text(before, key) !== text(after, key))
		.map((key) => `${key} ${text(before, key)} -> ${text(after, key)}`)
		.join(", ") || "field order";
}

function changedPlaces(before: PackEncounters, after: PackEncounters): string {
	const [was, now] = [before, after].map((record) => record[3].map((place) => JSON.stringify(place)));
	return [
		...now.filter((place) => !was.includes(place)).map((place) => `+${place}`),
		...was.filter((place) => !now.includes(place)).map((place) => `-${place}`),
	].join(" ") || "place order";
}

const EXAMPLES = 5;

export function formatSummary(summary: PartSummary[]): string[] {
	return summary.flatMap(({ part, total, ...kinds }) => {
		const { added, removed, changed } = kinds;
		const examples = Object.entries({ added, removed, changed }).flatMap(([kind, items]) => [
			...items.slice(0, EXAMPLES).map((item) => `  ${kind}: ${item}`),
			...(items.length > EXAMPLES ? [`  ... and ${items.length - EXAMPLES} more`] : []),
		]);
		return [`${part}: ${total} records, ${added.length} added, ${removed.length} removed, ${changed.length} changed`, ...examples];
	});
}

export function serializePart(records: readonly unknown[]): string {
	return records.map((record) => `${JSON.stringify(record)}\n`).join("");
}

export function parsePart<T>(text: string): T[] {
	return text.split("\n").filter((line) => line !== "").map((line) => JSON.parse(line) as T);
}
