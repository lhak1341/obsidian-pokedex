# Map: Gen-gated additions to the Pokédex

Label: wayfinder:map

Tracker: local markdown in `.scratch/gen-gated-additions/` (the layout `obsidian-coding-project` reads; `gh` is not installed on this PC). Tickets are `issues/NN-*.md`; a ticket's `Blocked by:` line is its blocking edge and `Claimed:` its claim.

## Destination

A spec of gen-gated additions: the move Category column (Physical/Special/Status from Gen 4) specified in full, plus a ranked list of the other later-gen features and era-correct data the user chose to keep, each with its activation gen and specified well enough to become its own implementation issue.

## Notes

- Domain: `CONTEXT.md` (Generation fallback, Active Gen row), `docs/multi-gen-expansion-plan.md` (prior per-gen research and out-of-scope rulings), `src/data/CLAUDE.md` (a new raw move field needs `StoredMove`/`isStale` work), `src/view/CLAUDE.md`.
- Skills: grilling + domain-modeling for grilling tickets; obsidian-plugin-dev for anything touching the view.
- Era-accuracy is in scope: data that changed between gens (move `past_values`, `past_types`, `past_abilities`, hidden abilities from Gen 5), not only mechanics that are new.
- Research findings go to `research/NN-*.md` here and are summarised in the ticket's `## Answer`; prototypes go to `prototypes/`. Nothing is committed without the user's yes.

## Decisions so far

- Charting grill (2026-12-11): one map, Category is its first item; era-accuracy in scope; the Category column follows the generation the move table actually shows (`shownGen >= 4`), not the Active Gen setting, and is hidden for Gen 1-3 (category was type-derived then); icon choice is a prototype; research classifies each candidate as Pokédex-shaped or battle-only and the user picks the keepers later.
- [Gen-by-gen catalog of Pokédex-shaped additions and era-changed data](issues/01-gen-catalog.md): PokeAPI serves per-era move values, typing, abilities (hidden abilities included) and base stats/EV yield, all ignored today; move Category is current-only (Water Shuriken needs an exception); `STAT_OVERRIDES` misses Gen 7/9 changes.
- [Category icons and the text/icon toggle](issues/02-category-icons.md): `astroid` / `circle-dot` / `eclipse`, filled circle in icon mode and a text pill in text mode, game-like orange/blue/grey, and Category gets its own toggle; narrow always-icon, labels, exact colours and the setting's name/default still open.
- [Which later-gen additions the spec keeps](issues/03-keepers.md): keeps, in order, Category, move values by era (game shown), stats and EV yield by era (lands the one Pokémon-cache change for all three `past_*` fields), typing plus dated types, abilities by era (the Pokémon-level items follow Active Gen); era data uses PokeAPI's own dating.
- [Category changes after Gen 4](issues/04-category-changes.md): mainline, only Water Shuriken (Physical in X/Y and OR/AS); the Legends games, both shown as move tabs here, recategorise Spikes, Stealth Rock, Double Hit (Legends: Arceus) and Dark Void (Legends: Z-A, sources disagree).
- [Category column, specified in full](issues/05-category-spec.md): after Type, `Cat`/`Cat`/`C`, always the icon below 400px; a "Category icons" toggle (off) after Type icons; `MoveDetail.category` with a staleness check; a five-row `CATEGORY_EXCEPTIONS` by version group applied when the move rows are drawn (Dark Void Special); no sort or filter.
- [Move values by era, specified](issues/06-move-values-spec.md): Type, Pow, Acc and PP follow the Shown game, unmarked; `CATEGORY_EXCEPTIONS` also carries power for the four Legends moves, other Legends and Champions values stay mainline; PokeAPI's few errors are accepted; Curse shows `???`; the Category issue saves the past values too, so moves are refetched once.
- [Per-era Pokémon data and stats by era, specified](issues/07-pokemon-era-data-spec.md): base stats and EV yield follow Active Gen from `past_stats`, Megas included; `STAT_OVERRIDES` is deleted; Gen 1-2 show Gen 3 EV yields; its issue saves all three `past_*` fields with one refetch; raw fields take `*AllGens` names so an unscoped read fails typecheck.
- [Typing and dated types by era, specified](issues/08-typing-spec.md): typing follows Active Gen everywhere, evolution cards and Megas included; newer Pokémon keep their oldest known typing; a type's chip and search suggestion hide only when it is newer than both Active Gen and every enabled generation; a selected chip stays until turned off.
- [Abilities by era, specified](issues/09-abilities-spec.md): abilities follow Active Gen in the panel, filter, quirks and Megas; Gen 1-2 show Gen 3's; newer Pokémon keep their oldest known, hidden one included; the label loses "(G5+)"; a selected ability keeps its chip until turned off; gaps in PokeAPI's hidden-ability data are accepted.

## Not yet specified

Nothing. The map is clear and hands off to `/to-spec`, then `/to-tickets`; [Assembling the spec](issues/10-assemble-spec.md) was closed as that handoff and lists what they still settle.

## Out of scope

- Z-Moves, Dynamax and Terastallization as battle mechanics: already ruled out in `docs/multi-gen-expansion-plan.md` ("battle-only mechanics, not dex traits"). Research confirmed none is linked to a species in PokeAPI (fixed Tera types are not served).
- Era-correct base friendship, catch rate and egg groups: PokeAPI serves them current-only, so they would need hand-kept tables, the kind `STAT_OVERRIDES` showed drift ([Which later-gen additions the spec keeps](issues/03-keepers.md)).
- TM/HM numbers per game, regional dex numbers, move and ability effect text by era, Pal Park and habitat, a type chart: new features, not era corrections to data the plugin shows; each would be its own effort (same ticket).
- The Gen 1 Special stat: five stats at Gen 1 would change the stat model across about 14 files for one generation; Gen 1 keeps six stats with the Gen 2 split values (same ticket).
