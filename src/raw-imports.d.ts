// Vite's `?raw` suffix imports a file's text unprocessed. Used by tests that
// scan a .svelte template (tsc cannot see into one); esbuild never bundles
// those imports, only vitest resolves them.
declare module "*?raw" {
	const content: string;
	export default content;
}

// A Data pack part, compressed by scripts/compress-pack.ts as esbuild bundles
// it. vitest can't resolve one.
declare module "*.jsonl" {
	const compressed: string;
	export default compressed;
}
