// Regenerates src/data/encounterLocations.json — a static per-base-species
// lookup of wild-encounter location areas, tagged by generation AND region,
// so the browse table's "Capture" column and the detail page's Breeding &
// Capture section can show where a Pokemon is caught in the wild (grouped by
// region for a generation whose games span more than one, e.g. Gen 3's
// FRLG-Kanto + RSE-Hoenn) without a runtime fetch per row (same reasoning as
// EVOLUTION_STAGES in constants.ts: this data is stable until a new
// generation ships, so a committed table beats adding a fetch to
// PokedexRepository's already-hot table-load path).
//
// Scope (v1): base species only (dex numbers 1..MAX_DEX_NUMBER), fetched by
// numeric id the same way PokedexRepository fetches a base row's RawPokemon.
// Regional-form varieties (Alolan/Galarian/Hisuian/Paldean) are NOT covered —
// looking them up requires deriveRegionalForms(species), which needs a
// species fetch per candidate on top of the encounters fetch itself, roughly
// doubling this script's already-3000+-request run. A regional-form row's
// encounterLocations is simply absent from this table and falls back to []
// (renders as "-", same as a Pokemon with no wild encounters at all) — a
// known residual gap, not a crash risk. Extend by keying additional entries
// under a variety's own pokemon.name (e.g. "rattata-alola") if this is worth
// closing later; toTableRow already looks up by pokemon.name, not species.id,
// so no normalize.ts change would be needed.
//
// Usage: bun run scripts/generate-encounters.ts

import { writeFileSync } from "node:fs";
import type { CapturePlace } from "../src/data/packParts";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";
import { capturePlaces, regionsByArea, type RawEncounter, type RawLocation } from "./capture-places";

const POKEAPI_BASE = "https://pokeapi.co/api/v2";
const MAX_DEX_NUMBER = 1025; // same bump-alongside-GENERATIONS reasoning as generate-evolution-stages.ts
const CONCURRENCY = 10; // same PokeAPI-friendly cap as PokeApiClient's own Semaphore

interface RawPokemonMinimal {
	name: string;
}

async function fetchJson<T>(url: string): Promise<T> {
	return withRetry(async () => {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url} -> ${res.status}`);
		return (await res.json()) as T;
	});
}

// Every Location resource lists its own region plus the location-areas it
// contains — walking all ~1100 of them once builds a complete areaName ->
// region map with no per-area fetch needed at all.
async function buildAreaRegionMap(): Promise<Map<string, string>> {
	const list = await fetchJson<{ results: { url: string }[] }>(`${POKEAPI_BASE}/location?limit=2000`);
	console.log(`fetched ${list.results.length} location resources`);

	const locations: RawLocation[] = [];
	const failures: { url: string; error: unknown }[] = [];

	await mapWithConcurrency(
		list.results,
		CONCURRENCY,
		async (r) => {
			locations.push(await fetchJson<RawLocation>(r.url));
		},
		(result) => {
			if ("error" in result) failures.push({ url: list.results[result.index].url, error: result.error });
		},
	);

	if (failures.length > 0) {
		const detail = failures.map((f) => `${f.url}: ${String(f.error)}`).join("\n");
		throw new Error(`${failures.length} location fetch(es) failed:\n${detail}`);
	}
	return regionsByArea(locations);
}

async function main() {
	const areaToRegion = await buildAreaRegionMap();

	const table: Record<string, CapturePlace[]> = {};
	const failures: { id: number; error: unknown }[] = [];

	const ids = Array.from({ length: MAX_DEX_NUMBER }, (_, i) => i + 1);

	await mapWithConcurrency(
		ids,
		CONCURRENCY,
		async (id) => {
			const [pokemon, encounters] = await Promise.all([
				fetchJson<RawPokemonMinimal>(`${POKEAPI_BASE}/pokemon/${id}`),
				fetchJson<RawEncounter[]>(`${POKEAPI_BASE}/pokemon/${id}/encounters`),
			]);
			const places = capturePlaces(encounters, areaToRegion);
			if (places.length > 0) table[pokemon.name] = places;
		},
		(result) => {
			if ("error" in result) failures.push({ id: ids[result.index], error: result.error });
		},
	);

	if (failures.length > 0) {
		const detail = failures.map((f) => `${f.id}: ${String(f.error)}`).join("\n");
		throw new Error(`${failures.length} encounters fetch(es) failed:\n${detail}`);
	}

	const path = new URL("../src/data/encounterLocations.json", import.meta.url);
	writeFileSync(path, JSON.stringify(table) + "\n");
	console.log(`wrote ${path.pathname} (${Object.keys(table).length} species with wild encounters)`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
