// Regenerates src/data/typeChart.json, which only committed-pack.test.ts reads,
// to compare with the Data pack's chart; both go with #106. How the chart is read from PokeAPI:
// type-chart.ts. src/data/typeChart.test.ts diffs the pack's against game data.
//
// Usage: bun run generate:type-chart

import { writeFileSync } from "node:fs";
import { POKEAPI_BASE } from "../src/data/constants";
import type { NamedApiResource } from "../src/data/types";
import { withRetry } from "../src/utils/retry";
import { battleTypes, type RawType, typeChartEras } from "./type-chart";

async function fetchJson<T>(url: string): Promise<T> {
	return withRetry(async () => {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url} -> ${res.status}`);
		return (await res.json()) as T;
	});
}

async function main() {
	const list = await fetchJson<{ results: NamedApiResource[] }>(`${POKEAPI_BASE}/type?limit=100`);
	const types: RawType[] = [];
	for (const entry of battleTypes(list.results)) types.push(await fetchJson<RawType>(entry.url));
	const eras = typeChartEras(types);

	const path = new URL("../src/data/typeChart.json", import.meta.url);
	writeFileSync(path, JSON.stringify(eras) + "\n");
	for (const era of eras) {
		console.log(`Gens ${era.generations.join(",")}: ${era.types.length} types`);
	}
	console.log(`wrote ${path.pathname}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
