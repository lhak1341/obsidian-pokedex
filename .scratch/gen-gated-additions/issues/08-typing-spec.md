# Typing and dated types by era, specified

Type: grilling
Status: resolved
Claimed: lhak1341 (session 2026-12-11, typing grill)
Blocked by: —

## Question

Specify typing by era to issue-ready: `past_types` scoped on the Active Gen row so the type badge, Type column, sort and Type filter agree; types gated by introduction (Fairy hidden below Gen 6, Dark/Steel below Gen 2) in the Type filter chips, Type suggestion, Quick jump and typo matching; and what happens to an active Fairy (or Dark/Steel) filter when Active Gen drops below that type's generation.

From Per-era Pokémon data and stats by era, specified (07-pokemon-era-data-spec.md): its issue already saves `past_types` on the Pokémon and Mega records, so this one only reads it. The raw row carries `typesAllGens`, and plain `types` exists only once Active Gen is applied. Old values get no marker, and PokeAPI's errors are accepted.

## Answer

Resolved 2026-12-11 with the user in one grill round; every recommendation was accepted. Agreed in conversation, not prototyped. PokeAPI figures come from [research/01-gen-catalog.md](../research/01-gen-catalog.md); they were not fetched again here.

- **What follows Active Gen:** typing, everywhere it is drawn or filtered: detail badges and accent colour, Type column, card colours and tap panel, evolution chain cards, Mega forms, Type filter. The move table's type is not part of this; it follows the Shown game (06-move-values-spec.md).
- **Rule:** a `past_types` entry's `generation` is the last one its typing held in, and it lists the whole typing. Active Gen takes the entry with the earliest generation at or after it, else the current typing.
- **Newer Pokémon and forms** keep their oldest known typing. At Active Gen 3, Clefairy is Normal and Gardevoir Psychic, while Sylveon, Alolan Ninetales and Mega Gardevoir show Fairy.
- **Offered types:** Dark and Steel date from Gen 2, Fairy from Gen 6, the rest from Gen 1. The Type filter hides a type only when it is newer than both Active Gen and every enabled generation. This amends Which later-gen additions the spec keeps (03-keepers.md), which hid them by Active Gen alone: every generation is enabled by default, so Sylveon would have had a Fairy badge and no chip to find it.
  - Active Gen 3, Gens 1-3 enabled: no Fairy chip.
  - Active Gen 3, all enabled: the Fairy chip stays and finds only the later Pokémon.
- **A selected type that stops being offered** keeps its chip, still selected, until the user turns it off; then the chip goes. The filter keeps applying and counting. Nothing clears it silently.
- **Type suggestion** offers only offered types. **Typo tolerance is unchanged:** a type name is exempt in every generation, or "steel" in a Gen 1-only list would fall back to Seel.
- **Sort:** nothing to do; Type is not a sortable Field.
- No marker on an old typing, and PokeAPI's errors are accepted (both from 07-pokemon-era-data-spec.md).
- No ADR: the rule is easy to change.

Implementation notes, proposed by the agent and not discussed:

- Blocked by the stats issue, which saves `past_types` and sets the `*AllGens` pattern.
- `ChainMember` (`entryChainMembers`) carries its own `types`, built apart from the row: give it `typesAllGens` and scope it too, or the evolution cards disagree with the badges above them. `accentColor` in `DetailScreen.svelte` reads the unscoped entry today.
- Type generations are a three-entry hand table beside `TYPE_NAMES`; no fetch of `/type`.
- One pure function (Active Gen, enabled generations, selected types) gives the chips; the suggestion uses the same offered list. `BrowseScreen` and `FilterBar` do not receive the enabled generations today.
- Tests: the rule on real values (Magnemite at Gen 1 and 2, Clefairy and Togetic at Gen 5 and 6, Sylveon at Gen 3); badge, filter and chain card agree for one row (`activeGenScope.test.ts`); offered types for both cases above, plus a selected type kept; no suggestion for a type not offered; "steel" still has no typo allowance.
- Text to correct in the same change: `CONTEXT.md` (Active Gen scoping, Active Gen row, Type suggestion, Chain member) and the Active gen setting's description, which names only stats, moves and flavor text.
