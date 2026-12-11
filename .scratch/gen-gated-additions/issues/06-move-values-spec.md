# Move values by era, specified

Type: grilling
Status: resolved
Claimed: lhak1341 (session 2026-12-11, move values grill)
Blocked by: —

## Question

Specify move values by era to issue-ready: power, accuracy, PP, type and effect chance resolved per field from `past_values` against the game shown (not the generation; Platinum and Let's Go change values mid-generation); which of those the move table shows (effect chance is not shown today); how it shares Category's `MoveDetail` and `moves/` cache path; and what the move tooltip and type colour do when a move's type changed (Charm Normal before Gen 6, Curse's `unknown` type before Black/White). Also from Category column, specified in full (05-category-spec.md): Spikes and Stealth Rock become Physical with 40 power in Legends: Arceus. Check whether `past_values` dates that power to the game; if it does not, their Pow cell shows "-" beside a Physical icon, so decide whether `CATEGORY_EXCEPTIONS` should also carry power.

## Answer

Resolved 2026-12-11 with the user in one grill round; every recommendation was accepted. Agreed in conversation, not prototyped. Evidence: [research/06-move-history-check.md](../research/06-move-history-check.md).

- **What follows the Shown game** (`CONTEXT.md`): Type, Pow, Acc and PP in the move table. Effect chance is neither shown nor stored. Applies to every game tab, Gen 3 included; there is no activation gen.
- **Rule:** `past_values[].version_group` is the game a change took effect in, and the entry holds the values from before it. Per field, the Shown game takes the first non-null value among entries whose version group comes after it, else the current value.
- **Legends moves:** a `CATEGORY_EXCEPTIONS` row may also carry power. Spikes and Stealth Rock 40 and Double Hit none in Legends: Arceus; Dark Void 60 in Legends: Z-A; the Water Shuriken rows carry none of their own. "No power" and "power not overridden" must stay distinct (`power: null` against an absent key). The exception wins over the era value.
- **Known limit:** PokeAPI dates no change to Legends: Arceus, Legends: Z-A or Champions, so apart from those four rows those tabs show mainline values.
- **PokeAPI's errors are accepted, not corrected by hand:** Luster Purge power before Gen 9; Grassy Glide, Wicked Blow and Glacial Lance power in Sword/Shield; Shore Up PP before Gen 9; Take Heart PP; eight Gen 3 accuracies. The list is in the research note. Reporting them upstream is a separate job.
- **No marker:** an era value looks like any other, and the move tooltip keeps its single description.
- **Curse:** type `unknown` in the Gen 3 and Gen 4 tabs, drawn as a `???` badge in the faint grey, with a question-mark icon in icon mode. `unknown` is not added to `TYPE_NAMES`, so it never reaches the Type filter.
- **Zero means none:** a power or accuracy of 0, current or past, is saved as `null` and drawn as "-" (Me First before Gen 5; Burning Bulwark, Tachyon Cutter and Dragon Cheer accuracy now).
- **Cache:** the Category issue saves the past values beside `category` with one staleness check, so `moves/` records are refetched once. This issue only reads them. The cache keeps PokeAPI's values by version group; the era is resolved when rows are drawn.
- No ADR: resolving when rows are drawn is easy to reverse.

Implementation notes, proposed by the agent and not discussed:

- The comparison needs a chronological list of version groups. `MOVE_VERSION_GROUPS` cannot serve: it lists FRLG before Emerald and lacks the groups changes are dated to, such as Gold/Silver. A version group missing from the list counts as later than every known game, so a new game's changes still give the shown games their old values. A test should pin that every `MOVE_VERSION_GROUPS` entry is in the list.
- One pure function (move detail plus version group, returning type, power, accuracy, PP and category) lets the era values and `CATEGORY_EXCEPTIONS` resolve in one place.
- Test cases: Tackle (35/95, then 50/100, then 40/100), Absorb in USUM / Let's Go / Sword/Shield, Hypnosis in D/P against Platinum, Charm and Curse for type, the four Legends rows.
- Check the question-mark icon live: both `circle-help` and `circle-question-mark` occur in Obsidian 1.16.1's bundle, but neither was drawn.
