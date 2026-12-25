import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { compressPart } from "./scripts/compress-pack";

export default defineConfig({
	plugins: [
		{
			// The Data pack's parts as main.js carries them, as esbuild's
			// compressPackPlugin makes them: so a test of a name lookup or the type
			// chart reads the committed pack through bundledPack.ts.
			name: "compress-pack",
			load(id) {
				return id.endsWith(".jsonl") ? `export default ${JSON.stringify(compressPart(readFileSync(id, "utf8")))};` : null;
			},
		},
	],
	resolve: {
		// The real "obsidian" package is types-only (no runtime module) — see
		// src/data/__fixtures__/obsidian-stub.ts for why this alias exists.
		alias: {
			obsidian: new URL("./src/data/__fixtures__/obsidian-stub.ts", import.meta.url).pathname,
		},
	},
	test: {
		include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
	},
});
