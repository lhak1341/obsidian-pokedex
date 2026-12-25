// The Data pack's fingerprint: the builder's sources, the plugin modules and
// tables they import, and the api-data commit among them (pack-source.ts). A
// pack whose fingerprint no longer matches was built by other code, so
// committed-pack.test.ts fails until `bun run build:pack`; a comment-only edit
// trips it too. Modules imported only for their types don't count.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));

// Paths from the repo root. esbuild follows the imports, so a new one joins
// by itself.
export async function packSources(): Promise<string[]> {
	const { metafile } = await esbuild.build({
		entryPoints: ["scripts/build-pack.ts"],
		absWorkingDir: root,
		bundle: true,
		write: false,
		metafile: true,
		format: "esm",
		platform: "node",
		packages: "external",
		logLevel: "silent",
	});
	return Object.keys(metafile.inputs).sort();
}

export async function packFingerprint(): Promise<string> {
	const hash = createHash("sha256");
	for (const path of await packSources()) {
		const source = readFileSync(join(root, path));
		hash.update(`${path}\n${source.length}\n`).update(source);
	}
	return hash.digest("hex");
}
