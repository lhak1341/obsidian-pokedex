import esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";
import sveltePreprocess from "svelte-preprocess";
import process from "process";
import { builtinModules as builtins } from "node:module";
import { compressPackPlugin } from "./scripts/compress-pack.ts";
import { stylesOptions } from "./scripts/styles.mjs";

const prod = process.argv[2] === "production";

const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: [
		"obsidian",
		"electron",
		"@codemirror/autocomplete",
		"@codemirror/collab",
		"@codemirror/commands",
		"@codemirror/language",
		"@codemirror/lint",
		"@codemirror/search",
		"@codemirror/state",
		"@codemirror/view",
		"@lezer/common",
		"@lezer/highlight",
		"@lezer/lr",
		...builtins,
	],
	plugins: [
		compressPackPlugin,
		esbuildSvelte({
			preprocess: sveltePreprocess(),
			compilerOptions: { runes: true, css: "injected" },
		}),
	],
	mainFields: ["svelte", "browser", "module", "main"],
	conditions: ["svelte", "browser"],
	format: "cjs",
	target: "es2020",
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	treeShaking: true,
	minify: prod,
	outfile: "main.js",
});

// Second entry: styles.src.css -> styles.css, inlining the @lhak/style alias layer.
const cssContext = await esbuild.context(stylesOptions);

if (prod) {
	await context.rebuild();
	await cssContext.rebuild();
	process.exit(0);
} else {
	await context.watch();
	await cssContext.watch();
}
