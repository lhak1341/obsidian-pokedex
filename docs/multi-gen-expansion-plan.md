# Adding a generation

How this app scopes data by generation, and the steps to add one. Gens 1-9 (#1-1025) shipped in 2026-07; each phase's log is in this file's git history (up to f505adc).

## Decisions that still hold

- **Active Gen is its own axis.** It picks which generation's data shows (stats, moves, flavor text, held items, capture) and never which Pokemon are visible; that is the enabled-generations setting and the Gen filter. It lives in the settings tab, and the view's title shows it ("Pokedex • Gen N"). CONTEXT.md: "Generation fallback", "Active Gen scoping", "Shown game".
- **Generation is a first-class axis.** A new game or generation is an entry in the tables below, not a mechanism of its own.
- **Forms.** Regional forms are rows of their own, since their types, stats, abilities and moves differ, and so are the Alternate forms (CONTEXT.md; a new generation's go in `scripts/alternate-forms.ts`, by the rule in its header). Mega and Gigantamax are toggles on the base species (CONTEXT.md "Variety toggle"). A new kind of form breaks "one species, one row", so it needs the user's go/no-go before work starts.
- **Out of scope:** Z-Moves, Dynamax and Terastallization (battle mechanics, not dex traits); the BDSP and Sword/Shield DLC version groups as move tabs (why: `MOVE_VERSION_TABS_BY_GEN`'s comments).

## Recipe: adding the next generation

In order; each step is independently testable. Tables are in `src/data/constants.ts` and the builder's code in `scripts/` (rules: `normalize.ts`) unless named. Take names and ids from PokeAPI responses, not memory.

1. **Dex range**: add the generation to `GENERATIONS`. `DEFAULT_ENABLED_GENERATIONS` follows.
2. **Move and flavor tables**: add its key to `MOVE_VERSION_TABS_BY_GEN` (version *groups*, `"black-white"`) and `FLAVOR_TEXT_TABS_BY_GEN` (*versions*, `"black"`; games share a tab only when their text is identical). Add the version groups to `VERSION_GROUP_RELEASE_ORDER`, in release order: it decides which of a move's past values each game shows, and a test fails without it. `FLAVOR_TEXT_VERSION_GROUPS`, derived from the flavor table, is the one "games this app supports" list: filter any new per-game field against it, as `normalizeHeldItemDetails` does, or a later game's data leaks into an earlier one (Parasect showed Gen 5's Balm Mushroom at Gen 4).
3. **Evolution conditions**: fetch the new species' real evolution chains and look for fields or triggers not yet modeled. Each goes raw field (`RawEvolutionChainLink`) → normalized field (`EvolutionNode`, `normalizeEvolutionChain`) → label (`describeEvolutionRequirement`), with a test of the first two in `scripts/normalize.test.ts` and of the label in `evolutionRequirement.test.ts` (`makeEvolutionNode`).
4. **Changed stats and EV yields**: no table to extend, since PokeAPI dates them (`past_stats`, CONTEXT.md "Active Gen scoping"). Step 5's `build:pack` brings the new entries. Check one species the games rebalanced: its `past_stats` has an entry for the previous generation. PokeAPI got the yield wrong in six such entries (`WRONG_PAST_EV_YIELDS`), so check the new entries' `effort` against the games. Game data per species: `pret/pokeemerald` `src/data/pokemon/species_info.h` (Gen 3), `pret/pokeplatinum` `res/pokemon/*/data.json` (Gen 4; `gh api`, batch blobs by GraphQL), Serebii's `pokedex-bw`/`-sm` pages later. Type chart and ability sources and how each was extracted: their tests' headers (Showdown read through `gh api -H 'Accept: application/vnd.github.raw' repos/smogon/pokemon-showdown/contents/<path>?ref=<sha>`). Bulbapedia answers 403.
5. **Data pack**: move the `api-data` commit and date in `scripts/pack-source.ts` to one that has the new generation, run `bun run build:pack`, and read its summary and diff: until then a hand-written new Pokémon, move, ability or item reads as unknown. How far it reads follows from `GENERATIONS`. It stops on what needs a decision:
   - an item with no game indices, unless its flavor text names a game in the hand-kept `ITEM_ONLY_VERSION_GROUPS` (`held-items.ts`; the Legends: Z-A Mega Stones), so a new game's items without indices go there; and a new berry category;
   - a key two moves or two abilities share (As One's pair aside, `SHARED_ABILITY_KEYS`), or a new `--`-named move that isn't a Z-move copy (`named-records.ts`);
   - a type PokeAPI dates differently from `TYPE_INTRODUCED_GEN` (`type-chart.ts`).

   A new generation either joins the last type chart era or starts its own: `generationTables.test.ts` pins the era starts, and a new era needs its own game-data source added to `src/data/__fixtures__/type-chart-references-*.json`, which `typeChart.test.ts` diffs it against. `committed-pack.test.ts` pins the row count, the number of chain members without a row, the one row missing from its own chain (Manaphy) and the images PokeAPI lacks: check each that changed before updating it.
6. **Curated tables**: PokeAPI has no field for these, so each is silently wrong until re-checked.
   - `FOSSIL_IDS`: a new fossil line.
   - `ALTERNATE_FORMS` and `DEFAULT_FORM_LABELS` (`scripts/alternate-forms.ts`): new non-regional forms that play differently, again over the whole dex, by the rule in the file's header; nothing reports one that is missing. An evolution gated on a new one closes to its default form's row, so read the build's chain changes.
   - `REGIONAL_FORMS`: the new region's forms, scanned over the *whole* dex, since forms are added to older species (18 of them for Alola).
   - `deriveMegaForms`' suffix labels (`-mega`, `-mega-x/-y/-z`), when a game adds Megas, and `MEGA_OWNERS` for one whose name doesn't say which row it belongs to (compare HP).
   - `CATEGORY_EXCEPTIONS`: a move whose Physical/Special/Status differs in one of the new games, or that the generation recategorised (PokeAPI then serves the new category for every older game too).
   - `QUIRKS`/`TRAITS` (`src/utils/quirksAndTraits.ts`): a new ability, move or yes/no property worth a filter.
7. **Sprites**: spot-check that PokeAPI has them for the new range. No code change so far.
8. **Verify**: `bun run check` and `bun run build`, then live (`docs/live-verification.md`): one Pokemon per new evolution condition, one whose stats changed (at the old and the new Active Gen), the row count, the new game tabs at the new Active Gen, rows hiding when the generation is disabled, and a species with held items for leaks between generations. `generationTables.test.ts` fails when a table disagrees with `GENERATIONS`; it cannot tell that a table's contents are right.

## Gotchas that recur

- A fixture that uses a real version group as "one this app doesn't support yet" breaks when that game ships. After step 2, grep the fixtures and tests for the new names and swap in one that is still unsupported.
- A new required field on `EvolutionNode`, `PokedexTableRow` or `RawSpecies` breaks typed fixtures, JSON ones included (`scripts/__fixtures__/bulbasaur-species.json`). `bun run typecheck` lists every site; rows need one edit, in `makeRow`.
- A variety's or version group's name is not proof it is real game content: check its data (`src/data/CLAUDE.md`, "PokeAPI").
- A DLC has its own version group and flavor versions in PokeAPI (`the-teal-mask`), but its species' moves and flavor text sat under the base game's names; the DLC names only dated evolution methods. Check each field live before adding a tab.
- `RegionalFormNav`'s pills were sized for one-word labels, and "Combat Breed" overflowed the identity column. For a longer label, compare the nav's `getBoundingClientRect()` with its column's.
- Moves, flavor text and Mega data all come from the Data pack, so a user gets them with the plugin release: nothing cached on a device goes stale, and no one has to clear a cache.
