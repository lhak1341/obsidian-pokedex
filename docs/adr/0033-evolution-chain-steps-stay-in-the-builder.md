# The builder's evolution chain steps stay separate

An architecture review (2026-12-26, candidate 5) proposed one module for the steps that make the chain a detail screen shows: cut the raw chain to the form's part (`chainOfForm`), rename PokeAPI's fields (`canonicalizeEvolutionChain`), walk it for the viewed form (`normalizeEvolutionChainForViewed`), find each form's id (`resolveEvolutionVarietyIds`), then set the first card's id and the hand-kept labels (`shownChain`, `scripts/pack-builder.ts`). Its reasons: only the caller knows the order, and `evolutionStrip.test.ts` ran some of the steps and not others, so its chains differed from the pack's for 51 of 1,137 rows.

On inspection:

- **There is one caller.** The pack's builder makes every chain, in two short functions (`chainOf`, `shownChain`). The plugin only reads the result. A wrapper would move those lines, not remove any.
- **The order is already tested.** Leaving out the first step, or the first card's id, fails a `buildPack` test.
- **The tests needed no builder.** `evolutionStrip.test.ts` now reads its chains from the committed pack. All its expectations held unchanged.
- **No bug came from the order.** Comparing every row's Evolution stage with the chain its screen shows did find one, Phione counted as evolving into Manaphy, but its cause was a missing rule in `chainOfForm`, which both already go through.

**Decision:** the steps stay separate functions, called in order by the builder. What the review was right about is done: the steps are synchronous, since nothing is fetched, and the interim `varietyName` is on a type of `normalize.ts`'s own, not on the plugin's `EvolutionNode`.

**Rejected:** the wrapper module (above). ADR-0005, which keeps the choice of a branch inside `buildEvolutionNode`, is untouched.

**Reopen when** a second caller needs a finished chain from raw records, or a bug comes from the steps' order.
