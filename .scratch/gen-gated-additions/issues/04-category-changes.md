# Category changes after Gen 4

Type: research
Status: resolved
Claimed: agent (2026-12-11)
Blocked by: —

## Question

Which moves changed category (Physical/Special/Status) after Gen 4, and in which game? PokeAPI serves only the current `damage_class` and `past_values` has no category key, so these go in a hand-kept exception list. Water Shuriken (Physical in Gen 6, Special from Gen 7) is the one known case; confirm whether it is the only one. Bulbapedia refuses fetching (403): use Serebii, Smogon, Showdown's data files, or the games' data dumps, and cite each source.

## Answer

- Mainline games: Water Shuriken is the only move whose category changed after Gen 4. It is Physical in X/Y and OR/AS (Showdown `data/mods/gen6/moves.ts` overrides `category: "Physical"`) and Special from Sun/Moon on. No gen mod from gen7 to gen9, including Let's Go, BDSP and the DLC mods, overrides category, and no mainline generation differs between its own games.
- Spin-off Legends games: Spikes and Stealth Rock are Physical (40 power) and Double Hit is Status in Legends: Arceus, and Dark Void is Special (60 power) in Legends: Z-A. All four cross the Status/damaging line. They are per-game rows, not per-generation (BDSP keeps the mainline categories).
- PokeAPI's `move_changelog.csv` has no damage class column, so the list stays hand-kept. Sources and quotes: [../research/04-category-changes.md](../research/04-category-changes.md).
