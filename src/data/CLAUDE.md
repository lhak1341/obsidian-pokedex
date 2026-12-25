# src/data (and the utils/view code that touches its cache)

## Fetching and stored records

- `PokeApiClient` throttles at the HTTP call site (two `Semaphore`s, 10 each: JSON oldest first, images newest first, so the rows on screen come before the ones scrolled past; an image asked for again while it waits moves to the front, `renewImageRequest`). Leave throttling there, not in `PokedexRepository`.
- The pokemon cache (store and mem) holds `StoredPokemon`, not `RawPokemon`: `toStoredPokemon` cuts moves to `MOVE_VERSION_GROUPS`, a projection with no normalize rule in it (a cached finished row was rejected, ADR-0015). Those groups start at Gen 3, so no Gen 1–2 learnset exists: a per-game check must skip Gens 1–2 (a Team's legality flagged every move there). Normalize functions take `StoredPokemon`; tests seed a cache with `toStoredPokemon(fixture)`, never a raw fixture.
- A field the cached records lack needs a staleness check on its read in `PokedexRepository.ts`, or an existing user's cache has it `undefined` and crashes instead of refetching: `pokemonIsStale` for a raw pokemon field, the same plus `StoredMove` for a move field, `isVarietyFormSource` for a Mega/Gigantamax one. Check that the key is present, since an empty list is a real answer. A new game tab's moves already refetch; flavor text does not, and needs a Settings → Clear cache. A fixture older than a check is refetched on every read, so a "served from the store" test uses a current-shape copy (`bulbasaur` from `fakes.ts`, `withDefaults` in `DetailLoadState.test.ts`), never an edit to the shared fixture.
- A value stable until the next generation that needs more than the pokemon and species responses is a committed table from `scripts/generate-*.ts` or a field of the Data pack, never a runtime fetch. The script calls the real exported function from `src/data` so it cannot drift, or fetches an endpoint nothing else uses; a second fact from the same walk joins the same pass. Write `JSON.stringify(table) + "\n"`.
- `generationTables.test.ts` checks the tables agree with `GENERATIONS`, not that they are fresh, and a regen picks up live PokeAPI drift (Meltan → Melmetal flipped #808/#809 once): diff the output and read the logged overrides before keeping it. Only the type chart and the defence-ability table are diffed against game data by a test.
- Browse rows come only from the Data pack (`getTableRows`: whole, synchronous, no loading or failed state). `toTableRow` runs in the builder and for a detail entry, and leaves capture places empty: the repository joins them on from the pack. A part is decoded on first use, so nothing the table's open runs may ask for a third part (pinned in `PokedexRepository.test.ts`). Only `main.ts` imports `bundledPack.ts`: vitest can't load a `.jsonl`, so a test passes `fixturePack({ rows, encounters })`.
- The Data pack (`src/data/pack/`) is never edited by hand: `bun run build:pack`, then read its summary and diff. Any edit to a file the builder imports, comments and generated JSON included, makes `committed-pack.test.ts` fail until that is run, so a rule the plugin and the builder share goes in a module that imports no generated data (`nameKeys.ts`), or the builder ends up reading what it writes. New PokeAPI data comes in only by moving the commit in `scripts/pack-source.ts`.

## Evolution chains and forms

- A bug reported against one regional form or chain is usually a whole category. Chains group by shape (Muk, Yamask, Corsola, Mime Jr, Obstagoon): check the shape comments in `normalize.ts` for siblings before calling a fix complete.
- `normalizeEvolutionChainForViewed(chain, { id, pokemonName, speciesName })` owns the own-suffix / ancestor-suffix / no-context choice, and the repository's extras stage (`entryExtras`) calls only that. Test a new chain shape there, from raw inputs, not with a hand-typed `formSuffix` context.
- A species-level view is wrong for a form that differs from its species. For a per-row fact, key by `pokemon.name` (`EVOLUTION_STAGE_OVERRIDES`) or check `evolutionReachByForm` first (plain Farfetch'd is final; its species entry says it evolves: CONTEXT.md "Evolution stage"). For a whole family, walk the **raw** chain as `evolutionFamilyDepth` does: `normalizeEvolutionChain`'s no-context view drops a branch gated on a regional form.
- PokeAPI's evolution schema drifts (2026: `base_form`/`evolved_form` became `required_pokemon_form`/`evolved_pokemon_form`, with `/pokemon-form/{id}` URLs, a different id space from `/pokemon/`). Every raw chain read goes through `canonicalizeEvolutionChain`, no id is parsed from a form URL, and a field is trusted only after checking a live response.

## Tests

- Pick the fake by what the class does. One that only orchestrates calls gets a narrow interface of `vi.fn()` stubs. One that needs real fetch/cache behavior (`DetailLoadState`) gets the repository over `FakePokeApiClient`, and holds or fails an answer at the client (each fake method is a `vi.fn`: wrap `getMockImplementation()`), never by spying on a repository method: a spy pins which method is called, not what it does.
- A client failure reaches only a record neither memory nor the store holds, so forget it first: `cache.remove(path)` for one the test seeded, `repository.clearAll()` for what a load left. `mapWithConcurrency` swallows per-item errors, so `getMoveDetailsForMoves` never rejects on one failed move.
- The fake answers at once and replaces the fetches themselves. So a test about overlapping work makes one answer slow (with instant or equal delays it can't fail), and request order and the concurrency cap are pinned with the real `PokeApiClient` over a mocked `requestUrl` (`PokeApiClient.test.ts`).
- `FakePokeApiClient`'s ids share one identity: every pokemon is the bulbasaur fixture (species 1, chain 1-3, the same image URLs), and the repository shares one in-flight fetch per cache path. What follows:
  - Whatever is keyed by that identity is shared by every id: a held fetch blocks every load on its path (two requests for one key share its outcome), `failIds.add(1)` fails every id (use ids ≥ 2), and a `failImagesWhere` URL fails for every id not yet in memory.
  - A record seeded only into the store is bulbasaur again once cleared: a test that clears and refetches it seeds it again, or serves it from the client too (`pokemonById`, a wrapped `fetchSpecies`).
  - An entry that must differ needs its own `pokemon.species` URL, `evolution_chain` URL and chain (`DetailLoadState.test.ts`, "a superseded load's chain members never land on the next entry"); a variety that must fail alone needs its own image URL.
- Build a `PokedexTableRow` with `makeRow` (a pack row with `makePackRow`), or `makeRegionalFormRow` when `id !== dexNumber` (it takes its generation explicitly); never a literal. Plain `abilities` / `types` / `stats` / `evYield` overrides mean values that never changed; a new `*AllGens` field gets one too, so tests that state plain values keep compiling. Anything that receives an Active Gen row gets `makeActiveGenRow(overrides, activeGen)`. All in `__fixtures__/rows.ts`.

## Cache

The store is per device, in IndexedDB, never in the vault (ADR-0011), behind the `CacheStore` port; tests use `MemoryCacheStore`. `IndexedDbCacheStore` has no unit test, since vitest has no IndexedDB: check it live. A missing database is a cold cache. Reads and writes never reject (a failed write is a cache that didn't fill), but `clear` does, so `clearAll` can reject: Clear cache turns that into a Notice.

**Images** (CONTEXT.md "Image set", "Entry load"):

- Stores hold bytes; the repository's `ImageMemory` makes the blob URLs that the `*DataUri` fields carry. Large images sit in an LRU (`IMAGE_MEMORY_BUDGET_BYTES`) and are revoked on eviction, so nothing keeps a detail's URLs across calls: `VarietyToggleState` re-asks on every select, and `mega-forms/`/`gigantamax-forms/` store an image-free `VarietyFormSource` (ADR-0002). Sprites and held item images (`getItemImage`) stay resident, because a revoked URL never loads in a new `<img>`, and a cache clear only forgets a path, never revokes (ADR-0028).
- No row or entry carries its Pokémon's sprite, and no load may wait for one: whatever draws it asks by id (`heldSprite`, then `getSprite`), which also stores it. Nothing downloads an image ahead of time.
- Artwork or HOME is the `render` argument of every call that loads the large portrait, never held on the repository (why: `getMegaForm`'s comment).
- A budget test's budget must fit every image its assertion needs live at once: one `loadEntryExtras` or form load is 3 budgeted images in parallel.

**Keys and clearing**:

- A regional form has one key, its numeric PokeAPI id (`pokemon/10229.json` for Hisuian Growlithe), read from the species' variety URL by `deriveRegionalForms`; its pack row has the same id. Older versions also wrote name-keyed copies, unread and removed only by Clear cache. Its own Pokédex text is `pokemon-forms/{variety}.json` (PokeAPI has it for Gen 7 forms only, 2026-11; the rest store an empty list).
- Code holding a `RegionalForm` reads its `generationId` (its own generation, CONTEXT.md "Regional form"), never `REGIONAL_FORMS` again; only `deriveRegionalForms` and `toTableRow` read a generation from the table.
- The one clear is `PokedexRepository.clearAll()`, never `CacheStore.clear()` alone (why: `clearAll`'s comment). A new memory cache is cleared there and read in the "clearAll empties the store and memory" test, since no other test notices a missing one.

## PokeAPI

- Trust PokeAPI's data, never a count, a name or a release date. A list endpoint is neither complete at a guessed limit, contiguous nor unique: pass a limit above the response's `count`, walk `results[].url`, and key by name, keeping the copy with data (`/pokemon?limit=1300` hid 46 "-mega" varieties, a shipped bug). A resource is real when its fields say so (`is_mega`, `move_learn_methods`, a non-empty learnset): Legends: Z-A's Megas were placeholder data in 2026-07 and real by 2026-11.
- A value resolved for an old generation can still be today's, because not every change is dated: before judging by one, check what the resolver leaves out. `MoveForGame.category` is PokeAPI's current category before Gen 4 too, where it followed the type (`attackCategory` in `utils/teamInsights.ts` derives it), and `resolveDatedStats` at Gen 1 gives today's two Special stats, since the single one is dropped (Gyarados reads 60 Special Attack; it was 100).
- Dated values (`past_*`) can be wrong, and so can memory of the games (six past EV yields were wrong, two suspected ones right): before shipping one, run the app's own rule over every cached record and diff it against game data (sources: `docs/multi-gen-expansion-plan.md` step 4).

## Debugging normalize.ts

Use a standalone script on live or cached data, not hand-tracing or eval probes: `docs/debugging-normalize.md`.
