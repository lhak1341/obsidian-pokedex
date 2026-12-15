# src/data (and the utils/view code that touches its cache)

Fetch, cache and normalization rules for raw PokeAPI data: `PokeApiClient`, `PokedexRepository`, `CacheStore`/`IndexedDbCacheStore`, `normalize.ts`, `constants.ts`.

## Fetching and stored records

- `PokeApiClient` throttles at the HTTP call site (an internal `Semaphore`, 10). Leave throttling there: splitting cache hits from misses in `PokedexRepository` once forced a full-range disk scan before the first table row could render.
- The pokemon cache (store and mem) holds `StoredPokemon`, not `RawPokemon`: `toStoredPokemon` cuts moves to `MOVE_VERSION_GROUPS` and three fields (145 → ~38 MB over 1,025 pokemon). It is a projection only, so no normalize rule lives in the cache, and a cached finished row was rejected (ADR-0015). Normalize functions take `StoredPokemon`; tests seed a cache with `toStoredPokemon(fixture)`, never a raw fixture.
- A field the cached records lack needs a staleness check on its read in `PokedexRepository.ts`, or an existing user's cache has it `undefined` and crashes instead of refetching. This covers a new raw field (`held_items` and the `past_*` lists, in `pokemonIsStale`; check that the key is present, since an empty list is a real answer), a new move field (extend `StoredMove` too) and a new Mega/Gigantamax field (`isVarietyFormSource`). Moves added by a new game tab already refetch (`storedMovesAreStale` compares the record's `moveVersionGroups`); flavor text does not, and needs a Settings → Refresh.
- A per-row value that needs more than the pokemon and species responses, and is stable until the next generation, is a committed table from `scripts/generate-*.ts`, never a runtime fetch (one visibly slowed the table load). The script calls the real exported function from `src/data` so it cannot drift (`generate-evolution-stages.ts`), or fetches an endpoint nothing else uses (`generate-encounters.ts`). A second fact from the same walk joins the same script and pass. Write `JSON.stringify(table) + "\n"`, or the missing newline shows as a diff.
- No gate catches a committed table going stale: `generationTables.test.ts` checks only that the tables agree with `GENERATIONS`. A regen also picks up live PokeAPI drift (Meltan → Melmetal flipped #808/#809 once), so diff `evolutionStages.json`, `finalEvolutionStage.json` and `evolutionStageOverrides.json` and read the logged override list before keeping it. `typeChart.json` is the one regen with a check: `typeChart.test.ts` diffs every era against game data from pret and Showdown, so PokeAPI drift fails the suite.

## Evolution chains and forms

- A bug reported against one regional form or chain is usually a whole category. Chains group by shape (Muk, Yamask, Corsola, Mime Jr, Obstagoon): check the shape comments in `normalize.ts` for siblings before calling a fix complete.
- `normalizeEvolutionChainForViewed(chain, { id, pokemonName, speciesName })` owns the own-suffix / ancestor-suffix / no-context choice, and the repository's extras stage (`entryExtras`) calls only that. Test a new chain shape there, from raw inputs, not with a hand-typed `formSuffix` context.
- A question about a whole family walks the **raw** chain (`evolves_to`), as `evolutionFamilyDepth` does. `normalizeEvolutionChain`'s no-context view picks one path and drops a branch gated on a regional form (it counted Farfetch'd as 0 stages).
- A per-row fact indexed by species id is wrong for a row whose form differs from its species (plain Farfetch'd is final; its species entry says it evolves). Key by `pokemon.name` (`EVOLUTION_STAGE_OVERRIDES`, `ENCOUNTER_LOCATIONS`) or check `evolutionReachByForm` first. See CONTEXT.md "Evolution stage".
- PokeAPI's evolution schema drifts (2026: `base_form`/`evolved_form` became `required_pokemon_form`/`evolved_pokemon_form`, with `/pokemon-form/{id}` URLs, a different id space from `/pokemon/`). Every raw chain read goes through `canonicalizeEvolutionChain`, no id is parsed from a form URL, and a field is trusted only after checking a live response.

## Tests

- `mapWithConcurrency` swallows per-item errors, so `cacheRange`, `refreshRange` and `getTableRows` never reject on one failed id, and `failIds` cannot make them. A class that only orchestrates repository calls (`GenerationCacheController`) is tested against a narrow `Pick<PokedexRepository, …>` of `vi.fn()` stubs; one that needs real fetch/cache behavior (`PokedexLoadState`, `DetailLoadState`) gets the repository over `FakePokeApiClient`.
- On that stack, hold or fail an answer at the client (each fake method is a `vi.fn`: wrap `getMockImplementation()`), never by spying on a repository method. A client failure reaches only a record neither memory nor the store holds: one a test seeded into the store, or one an earlier stage left (the Entry load's core after the table phase), fails only once forgotten: `cache.remove(path)` for one seeded file, `void repository.clearAll()` in `onRow` for both before returning. A spy pins which method is called, not what it does: after 952e38d made `load()` use a private method, both race guards could be deleted with every test green.
- `FakePokeApiClient`'s ids share one identity: every pokemon is the bulbasaur fixture (species 1, chain 1-3, the same image URLs), and the repository shares one in-flight fetch per cache path. What follows:
  - A held fetch blocks every load that reaches its path, and two requests for one key share its outcome.
  - `failIds.add(1)` fails every id; use ids ≥ 2 to fail one.
  - `getCacheStatus` counts only id 1 as cached after a `cacheRange` (every species is stored under id 1).
  - A failed image URL (`failImagesWhere`) fails that image for every id not yet in memory.
  - A record seeded only into the store is bulbasaur again once evicted: a test that evicts and refetches it (`refreshRange`, `clearRange`) serves it from the client too (`pokemonById`, a wrapped `fetchSpecies`; `serveRattataFromClient` in `PokedexRepository.test.ts`).
  - An entry that must differ needs its own `pokemon.species` URL, `evolution_chain` URL and chain (`DetailLoadState.test.ts`, "a superseded load's chain members never land on the next entry"); a variety that must fail alone needs its own image URL.
- A fixture is a frozen response, so one older than a staleness check is refetched on every read: the bulbasaur chain lacks `is_default`, and `bulbasaur.json` the `past_*` lists. A "served from the store" test uses a current-shape copy (`withDefaults` in `DetailLoadState.test.ts`, `bulbasaur` from `fakes.ts`), not an edit to the shared fixture.
- Build a `PokedexTableRow` with `makeRow`, or `makeRegionalFormRow` when `id !== dexNumber` (it takes its generation explicitly); never a literal. Plain `abilities` / `types` / `stats` / `evYield` overrides mean values that never changed; a new `*AllGens` field gets one too, so tests that state plain values keep compiling. Anything that receives an Active Gen row gets `makeActiveGenRow(overrides, activeGen)`. All in `__fixtures__/rows.ts`.

## Cache

The store is per device, in IndexedDB, never in the vault (ADR-0011), behind the `CacheStore` port; tests use `MemoryCacheStore`. Only `IndexedDbCacheStore`'s key logic is unit-tested, since vitest has no IndexedDB: check the rest live. A missing database is a cold cache, and writes are best-effort.

**Images** (CONTEXT.md "Image set", "Entry load"):

- Stores hold bytes; the repository's `ImageMemory` makes the blob URLs that the `*DataUri` fields carry. Large images sit in an LRU (`IMAGE_MEMORY_BUDGET_BYTES`) and are revoked on eviction, so nothing keeps a detail's URLs across calls: `VarietyToggleState` re-asks on every select, and `mega-forms/`/`gigantamax-forms/` store an image-free `VarietyFormSource` (ADR-0002). Sprites stay resident, because a revoked URL never loads in a new `<img>`.
- A cache clear only forgets a path and never revokes (ADR-0028).
- A new image-bearing stage takes the run's `ImageMode` and asks it for `sprite` or `optional`, never branching on `images` itself. `storeImage` stays its own write (ADR-0029).
- Artwork or HOME is the `render` argument of every call that loads or counts the large portrait, never held on the repository: held there, an artwork answer in flight once overwrote the HOME one after a switch.
- A budget test's budget must fit every image its assertion needs live at once: one `loadEntryExtras` or form load is 3 budgeted images in parallel.

**Keys and clearing**:

- A regional form has one key, its numeric PokeAPI id (`pokemon/10229.json` for Hisuian Growlithe), read from the species' variety URL by `deriveRegionalForms` and shared by the table load, Entry load and `cacheRange`. Name-keyed copies from before 2026-12-10 are unread, and `clearRange` removes them with the form. Its own Pokédex text is `pokemon-forms/{variety}.json` (PokeAPI has it for Gen 7 forms only, 2026-11; the rest store an empty list).
- A form's generation depends on the operation (CONTEXT.md "Regional form"). Code holding a `RegionalForm` reads its `generationId`, never `REGIONAL_FORMS` again; only two functions read a generation from the table, each taking the suffix from `extractFormSuffix` against its keys: `deriveRegionalForms` (a species' varieties) and `toTableRow` (one fetched pokemon, through `resolveRegionalFormSuffix`). Delete (`clearRange`) finds forms through `listCachedSpeciesIds()` whatever the range (ADR-0006); Cache, Refresh and `getCacheStatus` reach them through the base dex range. Mega and Gigantamax forms take the base range, keyed from the cached species/pokemon JSON: read that before removing the base files. A sweep gated on a condition can make the correctly scoped case unreachable while discovery is keyed by the old range, so live-verify both directions.
- `abilities/`, `items/`, `moves/` and `evolution-chain/` are shared across species, so only the global clear removes them. That is `PokedexRepository.clearAll()`, never `CacheStore.clear()` alone: a mem hit counts as cached, so a store-only clear leaves "N/N cached" and the files are never rewritten this session. Neither clear cancels a fetch in flight, which can still write afterwards. Per record, `clearRange` must forget the memory copy too: a new memory cache gets its forget there and a "clearRange forgets … in memory too" test, since no other test notices a missing one.
- A Cache or Refresh run's misses are `cacheRange`'s `uncachedIds`; a table load's dropped regional forms are `droppedForms` (CONTEXT.md "Dropped form"); `failedIds` stays base-only (ADR-0001). Retry hands both lists back to `retryMissing`, which owns the rule for what is still missing (CONTEXT.md "Missing entry").

**Probing live**:

- The database is `app.plugins.plugins['lhak-pokedex'].cache.name`.
- To prove a load is served by the store, run `new plugin.repository.constructor(countingClient, plugin.cache)` with a `Proxy` over `plugin.repository.client` that counts calls; the live repository's mem caches would answer first.
- To prove a prefetch writes what a later read needs, give both repositories an empty store (`CacheStore`'s eight methods over a `Map`): over the vault's real cache, a 0-request read once passed on data the old code had stored.

## PokeAPI

- `GET /pokemon?limit=N` silently truncates when `N` is below the true count (1351 as of Gen 8): pass `limit=2000` or read the response's count. A limit=1300 scan hid 46 "-mega" varieties and shipped a real bug.
- Judge a resource by its data (`is_mega`, `move_learn_methods`, an empty learnset), not by its name or whether its game is out: Legends: Z-A's Megas and `champions` were placeholder data in 2026-07 and real by 2026-11.
- List resources are not contiguous (8 of 541 evolution chain ids 404). Use `results[].url` from the list endpoint (`/evolution-chain?limit=600`).
- Dated values (`past_*`) can be wrong, and so can memory of the games: six past EV yields were wrong, and two suspected ones were right. Before shipping a dated field, run the app's own rule over every cached record and diff it against game data.
- Game data per species (stats, EV yields, types, abilities): Gen 3 `pret/pokeemerald` `src/data/pokemon/species_info.h`, Gen 4 `pret/pokeplatinum` `res/pokemon/*/data.json` (`gh api`; batch blobs by GraphQL). Later gens: Serebii's `pokedex-bw`/`-sm` pages. Bulbapedia answers 403.

## Debugging normalize.ts

Use a standalone script on live or cached data, not hand-tracing or eval probes: `docs/debugging-normalize.md`.
