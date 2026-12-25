// Builds the Data pack (CONTEXT.md) into src/data/pack/ from the fixed
// api-data commit in pack-source.ts. What it needs is downloaded once into
// .pack-source/ (gitignored), so a rebuild needs no network. pack-builder.ts
// decides what goes in and when to refuse; nothing is written after a refusal.
//
// Usage: bun run build:pack [--allow-removals]
//   --allow-removals  write the pack even though a Pokémon, move, ability or
//                     item in the current one has disappeared

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { PACK_PARTS, type PackInfo, type PackParts } from "../src/data/packParts";
import { mapWithConcurrency } from "../src/utils/concurrency";
import { withRetry } from "../src/utils/retry";
import { buildPack, parsePart, serializePart } from "./pack-builder";
import { packFingerprint } from "./pack-fingerprint";
import { API_DATA_COMMIT, API_DATA_DATE } from "./pack-source";
import { type CurrentPack, formatSummary } from "./pack-summary";

const API_DATA = `https://raw.githubusercontent.com/PokeAPI/api-data/${API_DATA_COMMIT}/data/api/v2`;
const CONCURRENCY = 10;
const sourceDir = fileURLToPath(new URL(`../.pack-source/${API_DATA_COMMIT}`, import.meta.url));
const packDir = fileURLToPath(new URL("../src/data/pack", import.meta.url));

const sourceFile = (path: string) => join(sourceDir, `${path}.json.gz`);
const infoFile = join(packDir, "pack.json");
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
	writeWhole(file, gzipSync(text));
}

// Renamed into place, so a stopped run leaves no half-written file.
function writeWhole(file: string, content: string | Uint8Array): void {
	writeFileSync(`${file}.tmp`, content);
	renameSync(`${file}.tmp`, file);
}

// What there is of it: a part whose file is missing has nothing to compare with.
function readCurrentPack(): CurrentPack {
	const parts = PACK_PARTS.filter((part) => existsSync(partFile(part))).map((part) => [part, parsePart(readFileSync(partFile(part), "utf8"))] as const);
	// An empty one would compare as a part nothing can disappear from.
	const empty = parts.filter(([, records]) => records.length === 0).map(([part]) => part);
	if (empty.length > 0) refuse("these parts of the current pack are empty: restore them from git first", empty);
	const info = existsSync(infoFile) ? (JSON.parse(readFileSync(infoFile, "utf8")) as Partial<PackInfo>) : {};
	return { ...(Object.fromEntries(parts) as Partial<PackParts>), imageExceptions: info.imageExceptions };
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
	const fresh = PACK_PARTS.filter((part) => !current[part]);
	if (fresh.length > 0) console.log(`Nothing to compare with, so all of it is new: ${fresh.join(", ")}`);

	let result = await buildPack(readRecord, current, { allowRemovals });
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
		result = await buildPack(readRecord, current, { allowRemovals });
	}
	if (!result.ok && result.sharedKeys.length > 0) refuse("a written name would find more than one record, or a shared name is no longer shared", result.sharedKeys);
	if (!result.ok) {
		refuse("these are in the current pack but not in the new one (--allow-removals if intended)", result.disappeared);
	}

	const info: PackInfo = {
		commit: API_DATA_COMMIT,
		date: API_DATA_DATE,
		imageExceptions: result.imageExceptions,
		fingerprint: await packFingerprint(),
	};
	mkdirSync(packDir, { recursive: true });
	for (const part of PACK_PARTS) writeWhole(partFile(part), serializePart(result.parts[part]));
	writeWhole(infoFile, `${JSON.stringify(info, null, "\t")}\n`);
	for (const line of formatSummary(result.summary)) console.log(line);
	console.log(`Wrote ${packDir} from api-data of ${API_DATA_DATE}`);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
