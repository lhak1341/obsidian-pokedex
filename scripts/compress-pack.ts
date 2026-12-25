// Puts the Data pack (CONTEXT.md) into main.js: each part's file, imported as
// `./pack/rows.jsonl`, becomes a string of its raw deflate stream in base64.
// src/data/DataPack.ts turns it back. Used by esbuild.config.mjs, and by
// vitest.config.ts so a test's import gives the same.

import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import type { Plugin } from "esbuild";

export function compressPart(text: string): string {
	return deflateRawSync(text, { level: 9 }).toString("base64");
}

export const compressPackPlugin: Plugin = {
	name: "compress-pack",
	setup(build) {
		build.onLoad({ filter: /\.jsonl$/ }, ({ path }) => ({
			contents: compressPart(readFileSync(path, "utf8")),
			loader: "text",
		}));
	},
};
