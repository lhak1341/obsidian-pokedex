# Pokémon data ships inside the plugin as a prebuilt pack

Supersedes [ADR-0001](0001-two-generation-membership-checks.md), [ADR-0002](0002-mega-form-cache-not-on-getOrFetch.md), [ADR-0004](0004-repository-cache-fields-not-a-slot-registry.md) and [ADR-0015](0015-no-derived-table-row-cache.md).

The plugin used to fetch every Pokémon's records from PokeAPI on each device, store them, and turn them into rows and detail screens as it read them. A first open took thousands of requests, a screen never opened before was empty offline, and each layer needed its own loading, failed, retry and stale states. The data changes only when PokeAPI does or a new game ships.

**Decision:** everything the plugin shows that comes from PokeAPI, except images, ships in `main.js` as the Data pack (CONTEXT.md).

- **Finished data, not PokeAPI's records.** The builder (`scripts/pack-builder.ts`, with the rules in `scripts/normalize.ts`) writes what the view reads, with dated values kept for every generation. The rules run once, on our machine, and none of them ships.
- **One record per line** (`src/data/pack/*.jsonl`), so a rebuild's git diff reads record by record.
- **Built by hand from a fixed commit.** `bun run build:pack` reads one commit of PokeAPI's `api-data` (`scripts/pack-source.ts`), so the same code gives the same pack, and new upstream data comes in only when someone moves that commit and reads the diff. A Pokémon, move, ability or item that disappears stops the build.
- **A stale pack fails a test.** `pack.json` holds a fingerprint of every module the builder runs, and `committed-pack.test.ts` compares it with the tree. That is the missing piece ADR-0015 named when it refused stored rows: nothing would have caught a rule changed without a rebuild.
- **No PokeAPI fallback.** A Pokémon the pack lacks is unknown. `PokeApiClient` downloads images and nothing else.
- **PokeAPI's errors come along.** The pack is as right as the commit it was built from, and agreeing with the old fetching path shows only that nothing changed. A known error is corrected in the builder, by a table kept by hand that says how it was checked (`WRONG_PAST_EV_YIELDS`: six Pokémon, against the games' own data). Only the type chart and the defence abilities are compared with game data by a test.

**Consequences:** rows, detail screens and Teams are whole at once and work offline, so their loading and failed states are gone. Corrections and new games reach users only with a plugin release. `main.js` is about 1.9 MB.

**Rejected:**

- **Downloading the pack separately.** It keeps `main.js` small, but brings back a first run that needs the network, a version to match against the plugin's, and failure states.
- **Keeping the streaming interface** (rows arriving in batches, with failed ids and retry) over the pack, to leave the view alone. Every caller would go on handling failures that can't happen.
- **Rewriting the view** along with the data. The view reads the same shapes as before, so the two changes don't need each other.

**Reopen when** `main.js` passes 3 MB, or users need new data sooner than a release can bring it.
