// Regenerates src/data/pokemonNames.json: every Pokémon a Team member can be,
// by its PokeAPI `pokemon.name` (what a team note stores), with its id and the
// generation the browse load scopes it by. So the Team screen can tell apart,
// offline, a misspelt name (not in the table), a member whose generation is
// turned off, and one that simply hasn't loaded (CONTEXT.md "Team member").
// Committed rather than fetched at runtime, like typeChart.json: it is stable
// until the next generation. A Pokémon PokeAPI adds later reads as unknown
// until this is run again (accepted, #63).
//
// The members are the browse rows, no more:
// - Each species' default variety, from /pokemon (ids 1 to the last
//   generation's end; its name can differ from the species', deoxys-normal).
//   Its generation is the GENERATIONS range its id falls in.
// - Each Regional form, found by the real deriveRegionalForms over the species
//   of every /pokemon variety whose name starts with a species name, so a
//   form is listed exactly when the browse load would build a row for it. Its
//   generation is the form's own (Alolan Rattata is Gen 7).
// Mega, Gigantamax, Totem and other varieties are not rows, so not members.
//
// Usage: bun run generate:pokemon-names

import { writeFileSync } from "node:fs";
import { GENERATIONS, POKEAPI_BASE, resolveGenerationId } from "../src/data/constants";
import { deriveRegionalForms, idFromUrl } from "../src/data/normalize";
import type { PokemonNameTable } from "../src/data/pokemonNames";
import type { RawSpecies } from "../src/data/types";
import { withRetry } from "../src/utils/retry";

interface NamedList {
	count: number;
	results: { name: string; url: string }[];
}

async function fetchJson<T>(url: string): Promise<T> {
	return withRetry(async () => {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url} -> ${res.status}`);
		return (await res.json()) as T;
	});
}

// A list endpoint is neither complete at a guessed limit (src/data/CLAUDE.md):
// read its count first, then ask for all of it.
async function fetchWholeList(endpoint: string): Promise<NamedList["results"]> {
	const { count } = await fetchJson<NamedList>(`${POKEAPI_BASE}/${endpoint}?limit=1`);
	const list = await fetchJson<NamedList>(`${POKEAPI_BASE}/${endpoint}?limit=${count + 100}`);
	if (list.results.length !== count) throw new Error(`/${endpoint}: ${list.results.length} of ${count}`);
	return list.results;
}

async function main() {
	const lastDex = GENERATIONS[GENERATIONS.length - 1].end;
	const [pokemon, species] = await Promise.all([fetchWholeList("pokemon"), fetchWholeList("pokemon-species")]);
	const table: PokemonNameTable = {};

	for (const entry of pokemon) {
		const id = idFromUrl(entry.url);
		if (id < 1 || id > lastDex) continue;
		// The same rule toTableRow gives a species row its generationId by.
		const generation = resolveGenerationId(id);
		if (generation === -1) throw new Error(`no generation for #${id} ${entry.name}`);
		table[entry.name] = [id, generation];
	}
	const defaults = Object.keys(table).length;
	if (defaults !== lastDex) throw new Error(`${defaults} default varieties for ${lastDex} dex numbers`);

	// The species of every non-default variety, by the longest species name its
	// name starts with; deriveRegionalForms then keeps only the regional ones.
	const speciesNames = species.map((s) => s.name).sort((a, b) => b.length - a.length);
	const candidates = new Set<string>();
	for (const entry of pokemon) {
		if (idFromUrl(entry.url) <= lastDex) continue;
		const owner = speciesNames.find((name) => entry.name.startsWith(`${name}-`));
		if (owner) candidates.add(owner);
	}
	let forms = 0;
	for (const name of [...candidates].sort()) {
		const raw = await fetchJson<RawSpecies>(`${POKEAPI_BASE}/pokemon-species/${name}`);
		for (const form of deriveRegionalForms(raw)) {
			if (form.key in table) throw new Error(`${form.key} listed twice`);
			table[form.key] = [form.id, form.generationId];
			forms++;
		}
	}

	const path = new URL("../src/data/pokemonNames.json", import.meta.url);
	writeFileSync(path, JSON.stringify(table) + "\n");
	console.log(`${defaults} species, ${forms} regional forms (from ${candidates.size} species with other varieties)`);
	console.log(`wrote ${path.pathname}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
