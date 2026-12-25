// Builds the Data pack (CONTEXT.md) into src/data/pack/ from the fixed
// api-data commit in pack-source.ts. What it needs is downloaded once into
// .pack-source/ (gitignored), so a rebuild needs no network. pack-builder.ts
// decides what goes in and when to refuse; nothing is written after a refusal.
//
// Usage: bun run build:pack [--allow-removals]
//   --allow-removals  write the pack even though a Pokémon in the current one
//                     has disappeared

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import type { PackInfo, PackParts } from "../src/data/packParts";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";
import { buildPack, formatSummary, parsePart, serializePart } from "./pack-builder";
import { packFingerprint } from "./pack-fingerprint";
import { API_DATA_COMMIT, API_DATA_DATE } from "./pack-source";

const API_DATA = `https://raw.githubusercontent.com/PokeAPI/api-data/${API_DATA_COMMIT}/data/api/v2`;
const CONCURRENCY = 10;
const sourceDir = fileURLToPath(new URL(`../.pack-source/${API_DATA_COMMIT}`, import.meta.url));
const packDir = fileURLToPath(new URL("../src/data/pack", import.meta.url));

const sourceFile = (path: string) => join(sourceDir, `${path}.json.gz`);
const partFile = (part: keyof PackParts) => join(packDir, `${part}.jsonl`);

function readRecord(path: string): unknown {
	const file = sourceFile(path);
	return existsSync(file) ? JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) : undefined;
}

async function download(path: string): Promise<void> {
	const text = await withRetry(async () => {
		const res = await fetch(`${API_DATA}/${path}/index.json`);
		if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
		return res.text();
	});
	JSON.parse(text); // a cut-off or non-JSON answer never becomes a file
	const file = sourceFile(path);
	mkdirSync(dirname(file), { recursive: true });
	// Renamed into place, so a stopped run leaves no half-written file.
	writeFileSync(`${file}.tmp`, gzipSync(text));
	renameSync(`${file}.tmp`, file);
}

function readCurrentPack(): PackParts | null {
	if (!existsSync(partFile("rows"))) return null;
	const read = <T>(part: keyof PackParts) => parsePart<T>(readFileSync(partFile(part), "utf8"));
	return { rows: read("rows"), encounters: read("encounters") };
}

function refuse(reason: string, names: string[]): never {
	console.error(`Pack not written: ${reason}`);
	for (const name of names) console.error(`  ${name}`);
	process.exit(1);
}

async function main() {
	const args = process.argv.slice(2);
	const unknown = args.filter((arg) => arg !== "--allow-removals");
	if (unknown.length > 0) refuse("unknown arguments", unknown);
	const allowRemovals = args.includes("--allow-removals");
	const current = readCurrentPack();
	if (!current) console.log("No current pack to compare with: everything is new.");

	let result = buildPack(readRecord, current, { allowRemovals });
	// Each round downloads what the last one turned out to need, until nothing
	// is missing. A failed download ends it, so no path is asked for twice.
	while (!result.ok && result.missing.length > 0) {
		const paths = result.missing;
		console.log(`Downloading ${paths.length} files`);
		const failed: string[] = [];
		await mapWithConcurrency(paths, CONCURRENCY, download, (r) => {
			if ("error" in r) failed.push(`${paths[r.index]}: ${String(r.error)}`);
		});
		if (failed.length > 0) refuse(`${failed.length} files failed to load`, failed);
		result = buildPack(readRecord, current, { allowRemovals });
	}
	if (!result.ok) {
		refuse("these Pokémon are in the current pack but not in the new one (--allow-removals if intended)", result.disappeared);
	}

	const info: PackInfo = { commit: API_DATA_COMMIT, date: API_DATA_DATE, fingerprint: await packFingerprint() };
	mkdirSync(packDir, { recursive: true });
	writeFileSync(partFile("rows"), serializePart(result.parts.rows));
	writeFileSync(partFile("encounters"), serializePart(result.parts.encounters));
	writeFileSync(join(packDir, "pack.json"), `${JSON.stringify(info, null, "\t")}\n`);
	for (const line of formatSummary(result.summary)) console.log(line);
	console.log(`Wrote ${packDir} from api-data of ${API_DATA_DATE}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
