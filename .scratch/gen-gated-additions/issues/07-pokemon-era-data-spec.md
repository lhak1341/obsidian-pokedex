# Per-era Pokémon data and stats by era, specified

Type: grilling
Status: resolved
Claimed: lhak1341 (session 2026-12-11, stats by era grill)
Blocked by: —

## Question

Specify the one Pokémon-cache change (`past_stats`, `past_types`, `past_abilities` read into the raw data with one staleness check) and base stats plus EV yield by era to issue-ready: `past_stats` replacing `STAT_OVERRIDES` (and `resolveStatsForGen`), Mega forms included, EV yield scoped on the Active Gen row (detail panel, EV filter); Gen 1 keeps six stats with the Gen 2 split values (the Special stat is out of scope). Which tests pin `STAT_OVERRIDES` today and what replaces them.

## Answer

Resolved 2026-12-11 with the user in one grill round; every recommendation was accepted. Agreed in conversation, not prototyped. PokeAPI figures come from [research/01-gen-catalog.md](../research/01-gen-catalog.md); they were not fetched again here.

- **What follows Active Gen:** base stats and EV yield, everywhere they are read (detail panel, table columns, Total, sort, stat-range filter, Card view and its tap panel, EV filter). There is no activation gen; PokeAPI dates each change.
- **Rule:** a `past_stats` entry's `generation` is the last one its values held in, and it lists only the stats that changed. Per stat, Active Gen takes the entry with the earliest generation at or after it, else the current value. Base stat and EV yield (`effort`) resolve together.
- **Active Gen 1 and 2:** six stats with the Gen 2 split values (the Gen 1 `special` entry is ignored) and the Gen 3 EV yields, though those games had stat experience instead of EVs.
- **Mega forms:** their stats follow the same rule (Mega Alakazam's Sp. Def changed in Gen 7). The Mega buttons stay available below Gen 6, showing the oldest known values.
- **`STAT_OVERRIDES` is deleted**, with no hand-kept corrections; PokeAPI's errors, if any, are accepted. The Gen 7 and Gen 9 changes and the six Gen 4 EV changes were not checked against a second source.
  - Amended 2026-12-11 by the user during #43: six Pokémon's wrong past EV yields are corrected by hand (`WRONG_PAST_EV_YIELDS`). Base stats and other yields matched the Gen 3 and Gen 4 game data.
- **No marker:** an era value looks like any other.
- **Cache:** this issue makes `past_stats`, `past_types` and `past_abilities` part of both the Pokémon record and the Mega record. One staleness check per record kind refetches a record missing any of the three, so each is refetched once and typing and abilities by era only read them. If the refetch fails (offline), that Pokémon is missing from the table until a retry, as when a game's moves are added; `getOrFetch` is unchanged.
- **Guard against unscoped reads:** the raw row carries `statsAllGens` and `evYieldAllGens`; plain `stats` and `evYield` exist only once Active Gen is applied, as `heldItemsAllGens` / `heldItems` do. Mega details get the same treatment, and typing and abilities by era follow the pattern.
- **Tests:** they replace `stats.test.ts`'s `resolveStatsForGen` cases and the `STAT_OVERRIDES` check in `generationTables.test.ts`.
  - Rule, on real PokeAPI values: Pikachu (Gen 6), Arbok (Gen 7, plus the ignored Special entry), Aegislash (Gen 8), Cresselia (Gen 9), Blissey (EV yield only), Mega Alakazam.
  - `activeGenScope.test.ts`'s check that columns, Total, sort and stat filter agree, extended to EV yield and the EV filter.
  - A Pokémon or Mega record missing any one of the three fields is refetched.
  - Known limit: no offline test notices PokeAPI changing its data later.
- No ADR: going back to a table is easy.

Implementation notes, proposed by the agent and not discussed:

- `toStoredPokemon` already keeps every raw field except trimmed moves, so recent records may hold `past_*` today (inferred from the code, not checked in a live cache). `RawPokemon` needs the types and `pokemonIsStale` the check. `toVarietyFormSource` picks its fields, so it must copy all three, and `isVarietyFormSource` must require them. That function also serves Gigantamax records, which do not need the fields: checking them too costs one needless refetch each.
- Check for the key's presence, not a non-empty list: most Pokémon have no past entries.
- `evYield` drops stats that yield 0, so resolve effort per stat before dropping zeros. Otherwise a yield that was or became 0 comes out wrong.
- Keep `scopeToActiveGen`'s memo: the same row at the same Active Gen must stay the same object.
- The `bulbasaur` fixture lacks the `past_*` fields, so it reads as stale; "served from the store" tests need a current-shape copy (`src/data/CLAUDE.md`).
- Text to correct in the same change: the Mega comment in `DetailScreen.svelte` ("no historical divergence is possible"), `CONTEXT.md` (Generation fallback, Active Gen scoping, Active Gen row), and the `STAT_OVERRIDES` steps in `docs/multi-gen-expansion-plan.md`'s Recipe.
