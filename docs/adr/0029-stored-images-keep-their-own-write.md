# Stored images keep their own write

An architecture review (2026-12-10, candidate 6) proposed one image lookup for both image modes (CONTEXT.md "Image set"): `storeImage`, the stored mode's write in `PokedexRepository`, as a second copy of `getOrFetchImage`'s lookup without its in-flight sharing, the two having drifted apart. The held lookup goes memory, in-flight, store read, network; the stored write checks memory, then `CacheStore.exists`, then fetches and writes, and shares nothing in flight.

The two differences are deliberate. The stored write checks `exists` rather than reading the bytes, since it never needs them. The missing in-flight sharing costs duplicate downloads only for an out-of-range chain member's sprite: `cacheRange` runs `getTableRows` first, which holds every in-range sprite, so an Entry load's chain stage skips those, and its large images and Variety forms are per id. Probed with a throwaway repository test over `FakePokeApiClient` (every id is in chain 1-3) and a `MemoryCacheStore` whose `writeBinary` counted each path: `cacheRange` over ids 2-3 wrote every image once except `images/1-sprite.png`, twice. In real data that takes two family members in one range loaded in the same 10-wide window sharing an out-of-range chain, such as Espeon and Umbreon (196, 197) with Eevee and its three Gen 1 evolutions: about ten ~1 KB sprites per Cache action, none on a repeat.

**Decision:** `storeImage` stays its own write, with no in-flight sharing. One lookup for both modes would branch on the mode inside it, where the image mode is picked once so that no stage branches on it, and deleting `storeImage` moves its three lines behind that branch rather than concentrating anything.

**Rejected:** one shared lookup for held and stored images; and the narrow fix, a per-path in-flight map for `storeImage` (a map, and its clear in `clearAll`, to save about 10 KB once per generation).

**Reopen when** stored writes start duplicating large images (a store path shared across ids beyond chain sprites), or a Cache action's duplicate downloads are measured to matter.
