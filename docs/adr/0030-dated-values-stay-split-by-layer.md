# Dated values stay split by layer: stored type, normalizer, resolver

An architecture review (2026-12-12, candidate 5) proposed one module per dated value (stats and EV yield, typing, abilities), each holding its stored type (`DatedStats`, `DatedTypes`, `DatedAbilities` in `types.ts`), its normalizer (`normalizeDated*` in `normalize.ts`) and its resolver (`resolveDated*` in `utils/stats.ts`, `typing.ts`, `abilities.ts`). Its reason: the resolvers rely on the normalizers storing `past` oldest first, and that agreement was said to be prose split across three files. It found no bug.

On inspection the agreement is already tested across the seam:

- **The tests go from raw response to scoped value.** `activeGenScope.test.ts` builds each row from PokeAPI-shaped records (`toTableRow(toStoredPokemon(...))`) and reads it through `scopeToActiveGen`, and each dated value has a "whatever order they are served in" test that serves the past entries out of order. Probed: removing the three `.sort((a, b) => a.throughGen - b.throughGen)` calls in `normalize.ts` fails the stats and typing tests. The abilities test then passed, because Clefairy's two past entries agree (both empty) on the slot that differs; it now serves a made-up second entry that disagrees on one slot, and removing `normalizeDatedAbilities`' sort alone fails it.
- **The interface the review wanted already exists.** "Raw in, scoped out" is `toTableRow`/`toMegaFormDetail`/`toChainMember` then `scopeToActiveGen`/`scopeMegaForm`/`scopeChainMembers`, and that is the test surface; no test calls a `resolveDated*` directly. A module per value would move the type, sort and resolver into one file without adding a test.
- **The files are cold.** The Active Gen series (#43, #44, #45) is done and no further dated value is known to be planned (inferred by the review, not checked against the issue list; the same reason as ADR-0027).

**Decision:** keep each dated value's stored type in `types.ts`, its normalizer in `normalize.ts` and its resolver in its `utils/` module. The stored order rule stays documented on each `Dated*` type.

**Rejected:** one module per dated value (above). Also weighed: resolvers that pick the earliest applicable entry whatever the order, so the normalizers stop sorting. It removes the shared rule but changes the stored shape `types.ts` documents, for no failure the tests do not already catch.

**Reopen when** a fourth dated value arrives, or the stored order of `past` must change.
