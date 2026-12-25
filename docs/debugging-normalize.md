# Debugging normalize.ts

Write a standalone script (`bun run /path/to/script.ts`) that imports the real source by absolute path and runs on live PokeAPI data (bun's own `fetch`, as `scripts/generate-*.ts` do, 10 in parallel and saved to disk so a rerun is free: 4,458 records took 103 s) or the plugin's cached JSON, with temporary `console.error` lines in the source, then revert; hand-tracing and eval probes mislead. Chain shapes as served 2026-11 are in `src/data/__fixtures__/evolution-chains-2026-11.json`; add one by dropping null/false/""/[] fields recursively, keeping `evolves_to`/`evolution_details`.

To get what the UI would get, not one function's output, run the real `PokedexRepository` in that script: a client object with its seven JSON fetches over `fetch` and an empty `fetchImageBinary`, a `Map` as the `CacheStore`, and a fake `objectUrls`. `loadEntry` with images `"store"` then hands every entry, chain and move to its callbacks with no Obsidian running.
