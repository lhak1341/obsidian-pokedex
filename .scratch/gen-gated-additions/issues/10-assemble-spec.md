# Assembling the spec

Type: grilling
Status: closed (handed off)
Claimed: lhak1341 (session 2026-12-11)
Blocked by: —

## Question

Turn the five resolved item specs into the spec the map's Destination names: what order the implementation issues go in and what blocks what, where the spec and its issues live (GitHub issues, or this folder), and whether any of it needs an ADR.

The items: Category column, specified in full (05-category-spec.md); Move values by era, specified (06-move-values-spec.md); Per-era Pokémon data and stats by era, specified (07-pokemon-era-data-spec.md); Typing and dated types by era, specified (08-typing-spec.md); Abilities by era, specified (09-abilities-spec.md).

Known so far: the Category issue also saves the past move values, and the stats issue saves all three `past_*` fields, so each comes before the items that read them. Each of the five says it needs no ADR on its own; check them together. The items' "Implementation notes" were proposed by the agent and not discussed with the user.

## Answer

Closed 2026-12-11 with the user's yes, without a grill: no design decision was left, so the map hands off to `/to-spec`, then `/to-tickets`.

- **Order and blocking** are settled in `/to-tickets`, where the user approves the breakdown. Starting point: the order in Which later-gen additions the spec keeps (03-keepers.md), with Category before move values, and stats before typing and abilities.
- **Where the spec lives** is named when `/to-spec` runs. `docs/agents/issue-tracker.md` says GitHub issues; this map uses local files.
- **ADR:** none planned; each of the five item specs says it needs none. They were not reviewed together.
- **Still to settle in `/to-spec`:** the test seams for the whole feature.
