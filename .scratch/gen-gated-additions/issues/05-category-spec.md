# Category column, specified in full

Type: grilling
Status: resolved
Claimed: lhak1341 (session 2026-12-11, category spec grill)
Blocked by: Category changes after Gen 4 (04-category-changes.md)

## Question

Specify the Category column to issue-ready: the points Category icons and the text/icon toggle (02-category-icons.md) left open (narrow widths always drawing the icon, header labels Cat / Cat / C, exact colour values, the new setting's name, default and place in the settings tab), the exception list from the research ticket and where it lives, the `RawMove` field and `moves/` cache staleness check, and whether the column sorts or filters. The research found four Legends-game exceptions besides Water Shuriken; both Legends games are move tabs in this plugin (`MOVE_VERSION_GROUPS` in `src/data/constants.ts`), so the list is keyed by version group. Open from the research: Dark Void in Legends: Z-A (Serebii and Bulbapedia say Special 60, Game8 and Dittobase say Status), and Z-A was checked only for Status/damaging crossings, not Physical/Special swaps.

## Answer

Resolved 2026-12-11 with the user in one grill round; every recommendation was accepted. The settings toggle and narrow forms were seen in the prototype for Category icons and the text/icon toggle (02-category-icons.md); the rest was agreed in conversation, not prototyped.

- **When it shows:** the move table's Category column shows when the Shown game (`CONTEXT.md`) is Gen 4 or later and is absent for Gen 1-3 tabs.
- **Position and headers:** right after Type, before Pow. Headers `Cat` / `Cat` / `C` at the wide / narrow (< 400px) / narrowest (< 280px) widths, `title="Category"`, as Pow and Acc are shortened.
- **Look:** text mode is a coloured pill, as the Type badge draws; icon mode is a filled circle with a white glyph (Physical `astroid`, Special `circle-dot`, Status `eclipse`), as the Type icons draw, with the category name as its tooltip. Below 400px the icon is always drawn whatever the toggle, as the Type column does.
- **Colours:** `--pkdx-category-physical|special|status` in `src/styles/pokemon-colours.css`, starting from `#E8702A` / `#3F7FD6` / `#9A9A9A`. Any that gives the white glyph less than 3:1 contrast is darkened just enough to reach it (the grey is about 2.8:1).
- **Setting:** a new toggle, "Category icons", off by default (text pills), placed right after Type icons in the settings tab's Display group; independent of Type icons. It is a `ViewSettings` field.
- **Data:** `RawMove` gains `damage_class: NamedApiResource`; `MoveDetail` gains `category: "physical" | "special" | "status"` (PokeAPI's current value). `getMoveDetails` adds the staleness check `!("category" in cached)`, so older `moves/` records are fetched again. A move still loading shows "…" like the other cells.
- **Exception list:** `CATEGORY_EXCEPTIONS` in `src/data/constants.ts`, keyed by version group, then move, then category, with each row's source cited. It is applied when the move rows for the Shown game are resolved; the cache keeps only PokeAPI's value. Rows: Water Shuriken Physical in `x-y` and `omega-ruby-alpha-sapphire`; Spikes and Stealth Rock Physical, Double Hit Status in Legends: Arceus; Dark Void Special in Legends: Z-A (following Serebii/Bulbapedia over Game8/Dittobase, with the disagreement noted in a comment). The comment also notes that Z-A was checked only for moves crossing between Status and damaging, not for Physical/Special swaps.
- **Sort and filter:** none. The move table has no sort or filter for any column today.
- **Handed on:** the Legends power of Spikes and Stealth Rock (40) goes to Move values by era, specified (06-move-values-spec.md). This ticket fixes only their category.
- No ADR: the choice of applying the exceptions when rows are drawn rather than in the cache is easy to reverse.

Added 2026-12-11 by Move values by era, specified (06-move-values-spec.md), agreed with the user:

- **Data:** this issue also saves the move's past values (type, power, accuracy, PP, by version group) on `MoveDetail`. The staleness check covers both fields, so `moves/` records are refetched once. A power or accuracy of 0 is saved as `null`.
- **Exception list:** a `CATEGORY_EXCEPTIONS` row may also carry power (Spikes and Stealth Rock 40, Double Hit none, Dark Void 60), so the Pow cell agrees with the Category beside it.
