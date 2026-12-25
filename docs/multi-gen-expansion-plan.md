# Adding a generation

How this app scopes data by generation, and the steps to add one. Gens 1-9 (#1-1025) shipped in 2026-07; each phase's log is in this file's git history (up to f505adc).

## Decisions that still hold

- **Active Gen is its own axis.** It picks which generation's data shows (stats, moves, flavor text, held items, capture) and never which Pokemon are visible; that is the enabled-generations setting and the Gen filter. It lives in the settings tab, and the view's title shows it ("Pokedex • Gen N"). CONTEXT.md: "Generation fallback", "Active Gen scoping", "Shown game".
- **Generation is a first-class axis.** A new game or generation is an entry in the tables below, not a mechanism of its own.
- **Forms.** Regional forms are rows of their own, since their types, stats, abilities and moves differ. Mega and Gigantamax are toggles on the base species (CONTEXT.md "Variety toggle"). A new kind of form breaks "one species, one row", so it needs the user's go/no-go before work starts.
- **Out of scope:** Z-Moves, Dynamax and Terastallization (battle mechanics, not dex traits); the BDSP and Sword/Shield DLC version groups as move tabs (why: `MOVE_VERSION_TABS_BY_GEN`'s comments).

## Recipe: adding the next generation

In order; each step is independently testable. Tables are in `src/data/constants.ts` unless named. Take names and ids from live PokeAPI responses, not memory.

1. **Dex range**: add the generation to `GENERATIONS`. `DEFAULT_ENABLED_GENERATIONS` follows.
2. **Move and flavor tables**: add its key to `MOVE_VERSION_TABS_BY_GEN` (version *groups*, `"black-white"`) and `FLAVOR_TEXT_TABS_BY_GEN` (*versions*, `"black"`; games share a tab only when their text is identical). Add the version groups to `VERSION_GROUP_RELEASE_ORDER`, in release order: it decides which of a move's past values each game shows, and a test fails without it. `FLAVOR_TEXT_VERSION_GROUPS`, derived from the flavor table, is the one "games this app supports" list: filter any new per-game field against it, as `normalizeHeldItemDetails` does, or a later game's data leaks into an earlier one (Parasect showed Gen 5's Balm Mushroom at Gen 4).
3. **Evolution conditions**: fetch the new species' real evolution chains and look for fields or triggers not yet modeled. Each goes raw field (`RawEvolutionChainLink`) → normalized field (`EvolutionNode`, `normalizeEvolutionChain`) → label (`describeEvolutionRequirement`), with a test through `normalize.test.ts`'s `node(overrides)` helper.
4. **Changed stats and EV yields**: no table to extend, since PokeAPI dates them (`past_stats`, CONTEXT.md "Active Gen scoping"). Step 2's new move tabs refetch every cached Pokémon (`storedMovesAreStale`), which brings the new entries; a cached Mega form has no such marker and keeps the old values as current ones until a Settings → Refresh. Check one species the games rebalanced: its `past_stats` has an entry for the previous generation. PokeAPI got the yield wrong in six such entries (`WRONG_PAST_EV_YIELDS`), so check the new entries' `effort` against the games. Game data per species: `pret/pokeemerald` `src/data/pokemon/species_info.h` (Gen 3), `pret/pokeplatinum` `res/pokemon/*/data.json` (Gen 4; `gh api`, batch blobs by GraphQL), Serebii's `pokedex-bw`/`-sm` pages later. Type chart and ability sources and how each was extracted: their tests' headers (Showdown read through `gh api -H 'Accept: application/vnd.github.raw' repos/smogon/pokemon-showdown/contents/<path>?ref=<sha>`). Bulbapedia answers 403.
5. **Generated tables**: raise `MAX_DEX_NUMBER` in `scripts/generate-evolution-stages.ts` and `scripts/generate-encounters.ts`, rerun both, and diff the output (`src/data/CLAUDE.md`). Rerun `bun run generate:type-chart` too: it walks `GENERATIONS`, so it has no limit to raise, and its log names the eras. A new generation either joins the last era or starts its own; `generationTables.test.ts` pins the era starts, and a new era needs its own game-data source added to `src/data/__fixtures__/type-chart-references-*.json`, which `typeChart.test.ts` diffs it against. Rerun `bun run generate:holdable-items` as well: it dates each item by its game indices, and fails on an item with none unless its flavor text names a game in its hand-kept `ITEM_ONLY_VERSION_GROUPS` (the Legends: Z-A Mega Stones), so a new game's items without indices go there. Rerun `bun run generate:move-ability-names` for the new generation's moves and abilities: until then a hand-written new one reads as one the tables don't know, and the run fails on a key two moves or two abilities share (As One's pair aside, `SHARED_ABILITY_KEYS`) or a new `--`-named move that isn't a Z-move copy. Last, move the `api-data` commit and date in `scripts/pack-source.ts` to one that has the new generation and run `bun run build:pack`; `committed-pack.test.ts` pins the row count.
6. **Curated tables**: PokeAPI has no field for these, so each is silently wrong until re-checked.
   - `FOSSIL_IDS`: a new fossil line.
   - `REGIONAL_FORMS`: the new region's forms, scanned over the *whole* dex, since forms are added to older species (18 of them for Alola).
   - `deriveMegaForms`' suffix labels (`-mega`, `-mega-x/-y/-z`), when a game adds Megas.
   - `CATEGORY_EXCEPTIONS`: a move whose Physical/Special/Status differs in one of the new games, or that the generation recategorised (PokeAPI then serves the new category for every older game too).
   - `QUIRKS`/`TRAITS` (`src/utils/quirksAndTraits.ts`): a new ability, move or yes/no property worth a filter.
7. **Sprites**: spot-check that PokeAPI has them for the new range. No code change so far.
8. **Verify**: `bun run check` and `bun run build`, then live (`docs/live-verification.md`): one Pokemon per new evolution condition, one whose stats changed (at the old and the new Active Gen), the row count, the new game tabs at the new Active Gen, rows hiding when the generation is disabled, and a species with held items for leaks between generations. `generationTables.test.ts` fails when a table disagrees with `GENERATIONS`; it cannot tell that a table's contents are right.

## Gotchas that recur

- A fixture that uses a real version group as "one this app doesn't support yet" breaks when that game ships. After step 2, grep the fixtures and tests for the new names and swap in one that is still unsupported.
- A new required field on `EvolutionNode`, `PokedexTableRow` or `RawSpecies` breaks typed fixtures, JSON ones included (`bulbasaur-species.json`). `bun run typecheck` lists every site; rows need one edit, in `makeRow`.
- A variety's or version group's name is not proof it is real game content: check its data (`src/data/CLAUDE.md`, "PokeAPI").
- A DLC has its own version group and flavor versions in PokeAPI (`the-teal-mask`), but its species' moves and flavor text sat under the base game's names; the DLC names only dated evolution methods. Check each field live before adding a tab.
- `RegionalFormNav`'s pills were sized for one-word labels, and "Combat Breed" overflowed the identity column. For a longer label, compare the nav's `getBoundingClientRect()` with its column's.
- Cached flavor text is trimmed to the tables at fetch time, so species from *every* generation lack the new games' text until a Settings → Refresh. Moves refetch themselves (`storedMovesAreStale`), and a new `REGIONAL_FORMS` suffix needs no cache work.
