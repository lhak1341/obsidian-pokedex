# src/data (and the utils/view code that touches its cache)

## The Data pack and image downloads

- `PokeApiClient` downloads images only, and throttles at the HTTP call site (one `Semaphore` of 10, newest first, so the rows on screen come before the ones scrolled past; an image asked for again while it waits moves to the front, `renewImageRequest`). Leave throttling there, not in `PokedexRepository`.
- The plugin reads Pokémon data only from the Data pack (ADR-0031). What turns PokeAPI's records into it lives in `scripts/`: `normalize.ts` (rules, and corrections like `WRONG_PAST_EV_YIELDS`), `pokeapi-types.ts` (raw types), `pack-builder.ts`. `src/` never imports from `scripts/` outside a test. Learnsets cover `MOVE_VERSION_GROUPS`, which start at Gen 3, so no Gen 1–2 learnset exists: a per-game check must skip Gens 1–2 (a Team's legality flagged every move there).
- New data from PokeAPI is a field or part of the Data pack, never a runtime fetch.
- `generationTables.test.ts` checks the hand-kept tables and the pack agree with `GENERATIONS`, not that they are right. A newer `api-data` commit brings PokeAPI's drift too (Meltan → Melmetal flipped #808/#809 once): read the build's summary and diff before keeping it. Only the type chart and the defence-ability table are diffed against game data by a test.
- `PokedexRepository`'s data reads are synchronous and never wait or fail (`getTableRows`, `getEntry`, `getLearnset`, `getEvolutionChain`, `getMoveDetails`, the descriptions), so nothing new that shows them gets a loading or failed state. A part is decoded on first use, so nothing the table's open runs may ask for a third part (pinned in `PokedexRepository.test.ts`). Learnsets and Pokédex texts are read through `recordsNamed` (one Pokémon's lines parsed), never `records`, which would hold every learnset in memory. The name lookups and the type chart (`moveNames.ts`, `typeChart.ts` and kin) read `bundledPack` themselves, at the first lookup and never at import, so nothing the pack's builder imports may import one. Under vitest `bundledPack` is the committed pack (`vitest.config.ts` loads its `.jsonl` parts); a repository test that needs known data still passes `fixturePack({ rows, encounters })`.
- The Data pack (`src/data/pack/`) is never edited by hand: `bun run build:pack`, then read its summary and diff. The summary shows five changes a part, so "nothing else changed" is proved by copying the pack first and comparing every old record field by field, the intended field left out. Any edit to a file the builder imports, comments included, makes `committed-pack.test.ts` fail until that is run, so a rule the plugin and the builder share goes in a small module of its own that never reads the pack (`nameKeys.ts`, `chainIds.ts`), or the builder ends up reading what it writes. New PokeAPI data comes in only by moving the commit in `scripts/pack-source.ts`.

## Evolution chains and forms

- A bug reported against one regional form or chain is usually a whole category. Chains group by shape (Muk, Yamask, Corsola, Mime Jr, Obstagoon): check the shape comments in `scripts/normalize.ts` for siblings before calling a fix complete.
- `normalizeEvolutionChainForViewed(chain, { id, pokemonName, speciesName })` owns the own-suffix / ancestor-suffix / no-context choice, and the pack's builder calls only that. Test a new chain shape there, from raw inputs, not with a hand-typed `formSuffix` context.
- A species-level view is wrong for a form that differs from its species. For a per-row fact, key by `pokemon.name` or check `evolutionReachByForm` first (plain Farfetch'd is final; its species entry says it evolves: CONTEXT.md "Evolution stage"). For a whole family, walk the **raw** chain as `evolutionFamilyDepth` does: `normalizeEvolutionChain`'s no-context view drops a branch gated on a regional form.
- PokeAPI's evolution schema drifts (2026: `base_form`/`evolved_form` became `required_pokemon_form`/`evolved_pokemon_form`, with `/pokemon-form/{id}` URLs, a different id space from `/pokemon/`). Every raw chain read goes through `canonicalizeEvolutionChain`, no id is parsed from a form URL, and a field is trusted only after checking a live response.

## Tests

- Pick the fake by what the class does. One that only orchestrates calls gets a narrow interface of `vi.fn()` stubs. One that needs real image behavior (`DetailLoadState`, `VarietyToggleState`) gets the repository over `FakePokeApiClient`, and holds or fails an answer at the client (each fake method is a `vi.fn`: wrap `getMockImplementation()`), never by spying on a repository method: a spy pins which method is called, not what it does.
- A client failure reaches only an image neither memory nor the store holds: use an id the test hasn't loaded, or `repository.clearAll()` first.
- The fake answers at once and replaces the fetches themselves. So a test about overlapping work makes one answer slow (with instant or equal delays it can't fail), and request order and the concurrency cap are pinned with the real `PokeApiClient` over a mocked `requestUrl` (`PokeApiClient.test.ts`).
- Build a `PokedexTableRow` with `makeRow` (a pack row with `makePackRow`), or `makeRegionalFormRow` when `id !== dexNumber` (it takes its generation explicitly); never a literal. Plain `abilities` / `types` / `stats` / `evYield` overrides mean values that never changed; a new `*AllGens` field gets one too, so tests that state plain values keep compiling. Anything that receives an Active Gen row gets `makeActiveGenRow(overrides, activeGen)`. All in `__fixtures__/rows.ts`.

## Cache

The store is per device, in IndexedDB, never in the vault (ADR-0011), behind the `CacheStore` port; tests use `MemoryCacheStore`. `IndexedDbCacheStore` has no unit test, since vitest has no IndexedDB: check it live. A missing database is a cold cache. `readBinary` and `writeBinary` never reject (a failed write is a cache that didn't fill), but `keys`, `remove` and `clear` do: Clear images turns `clearAll`'s rejection into a Notice, and `main.ts` drops `removeOldRecords`'s, since the next start tries again.

**Images** (CONTEXT.md "Image set"):

- Stores hold bytes; the repository's `ImageMemory` makes the blob URLs that the `*DataUri` fields carry. Large images sit in an LRU (`IMAGE_MEMORY_BUDGET_BYTES`) and are revoked on eviction, so nothing keeps a detail's URLs across calls: `VarietyToggleState` re-asks on every select. Sprites and held item images (`getItemImage`) stay resident, because a revoked URL never loads in a new `<img>`, and a cache clear only forgets a path, never revokes (ADR-0028).
- No row or entry carries its Pokémon's sprite, and no load may wait for one: whatever draws it asks by id (`heldSprite`, then `getSprite`), which also stores it. Nothing downloads an image ahead of time.
- Artwork or HOME is the `render` argument of every call that loads the large portrait, never held on the repository (why: `getLargeImages`'s comment).
- A budget test's budget must fit every image its assertion needs live at once: one `getLargeImages` or `getFormImages` is 3 budgeted images in parallel.

**Keys and clearing**:

- An image is stored by id for a Pokémon, regional or alternate form (`images/10229-artwork.png`, Hisuian Growlithe) and by PokeAPI name for a Mega or Gigantamax form (`images/venusaur-mega-artwork.png`): changing either orphans every stored image. Every key ends in `.png`: `removeOldRecords` deletes any other at each start (the JSON records older versions stored), so a new kind of stored entry must be let through there first. The database version stays 1, so 0.6.0 can still open the store (ADR-0032).
- A row's `generationId` is its own generation (CONTEXT.md "Regional form"): only the builder (`deriveRegionalForms`, `toPackRow`) reads one from `REGIONAL_FORMS` or `ALTERNATE_FORMS`. A default row is `id === dexNumber`, never `formLabel === null` ("Normal Deoxys").
- A new row, name or label is also text that lookups match, so after adding some, probe each lookup with an old query: the label "10%" made a search for "10" find Zygarde, and `lycanroc-dusk`, shorter than `lycanroc-midday`, would have become the suggestion for a bare "lycanroc" (#112). Every test on the new rows passed.
- The one clear is `PokedexRepository.clearAll()`, never `CacheStore.clear()` alone (why: `clearAll`'s comment). A new memory cache is cleared there and read in the "clearAll empties the store and memory, so every image is asked for again" test, since no other test notices a missing one.

## PokeAPI

- PokeAPI keeps alternate forms in two places, so a survey of one misses the other: walk both. A species' `varieties` have a `/pokemon` record each, with their own stats and moves (Midnight Lycanroc, Wash Rotom); a record's `forms` are looks of that one Pokémon (Vivillon's 20 patterns, Unown's letters), except Arceus and Silvally, whose type changes there.
- Trust PokeAPI's data, never a count, a name or a release date. A name doesn't say whose form it is either: compare stats (a Mega keeps its base's HP, so `floette-mega` at 74 is Eternal Floette's, not plain Floette's at 54). A list endpoint is neither complete at a guessed limit, contiguous nor unique: pass a limit above the response's `count`, walk `results[].url`, and key by name, keeping the copy with data (`/pokemon?limit=1300` hid 46 "-mega" varieties, a shipped bug). A resource is real when its fields say so (`is_mega`, `move_learn_methods`, a non-empty learnset): Legends: Z-A's Megas were placeholder data in 2026-07 and real by 2026-11.
- A value resolved for an old generation can still be today's, because not every change is dated: before judging by one, check what the resolver leaves out. `MoveForGame.category` is PokeAPI's current category before Gen 4 too, where it followed the type (`attackCategory` in `utils/teamInsights.ts` derives it), and `resolveDatedStats` at Gen 1 gives today's two Special stats, since the single one is dropped (Gyarados reads 60 Special Attack; it was 100).
- Dated values (`past_*`) can be wrong, and so can memory of the games (six past EV yields were wrong, two suspected ones right): before shipping one, run the builder's own rule over every record in `.pack-source/` and diff it against game data (sources: `docs/multi-gen-expansion-plan.md` step 4).

## Debugging scripts/normalize.ts

Use a standalone script on PokeAPI's records, not hand-tracing or eval probes: `docs/debugging-normalize.md`.
