# Which later-gen additions the spec keeps

Type: grilling
Status: resolved
Claimed: lhak1341 (session 2026-12-11, keepers grill)
Blocked by: Gen-by-gen catalog of Pokédex-shaped additions and era-changed data (01-gen-catalog.md)

## Question

From the research catalog, which items does the spec keep, at which activation gen each, and in what order? Each kept item becomes a section of the spec; the rest go to the map's Out of scope with a reason.

## Answer

Resolved 2026-12-11 with the user in a two-round grill.

Kept, in implementation order (each becomes a spec section):

1. **Category column**: shown when the game shown is Gen 4 or later, with a hand-kept exception list for moves whose category changed later (Water Shuriken so far; Category changes after Gen 4 (04-category-changes.md) confirms the list).
2. **Move values by era** (power, accuracy, PP, type, effect chance), keyed to the game shown in the move table; shares Category's `MoveDetail` and `moves/` cache path.
3. **Base stats and EV yield by era** from `past_stats`, replacing `STAT_OVERRIDES` (which misses Gen 7's 25 buffs and Gen 9's Cresselia/Zacian/Zamazenta), Mega forms included. This item's issue lands the one Pokémon-cache change: `past_stats`, `past_types` and `past_abilities` together, one staleness check, so users refetch once.
4. **Typing by era plus dated types**: `past_types` scoped by Active Gen everywhere typing is read; Fairy hidden below Gen 6, Dark/Steel below Gen 2 (amended by 08-typing-spec.md: hidden only when newer than every enabled generation too).
5. **Abilities by era**: `past_abilities` scoped by Active Gen in the Abilities panel, Ability filter and quirks (hidden abilities only where the data has them).

Activation: only Category has a fixed gen (4). Era data has none; each change is dated by PokeAPI. Pokémon-level data follows Active Gen; move-row data follows the game shown (written into `CONTEXT.md` as Shown game).

Ruled out of scope (map's Out of scope): era-correct base friendship, catch rate and egg groups (served current-only, would need hand-kept tables); new per-game features (TM/HM numbers, regional dex numbers, effect text by era, Pal Park/habitat, a type chart); the Gen 1 Special stat (Gen 1 keeps six stats with the Gen 2 split values).
