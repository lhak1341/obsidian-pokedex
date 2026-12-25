# A cache clear never revokes a blob URL

An architecture review (2026-12-10, candidate 3) found that a cache clear broke the images of every open Pokédex leaf. `clearRange` (Settings: Delete or Refresh a generation) and `clearAll` (Clear cache) dropped each cleared image from `ImageMemory` and revoked its blob URL, sprites included, and a test pinned it. Nothing told the leaves: `PokedexLoadState` rebuilds rows only on `load`, `retry` or `setScope`, so rows kept the revoked URLs. Both layouts draw a window of rows (ADR-0016, ADR-0019) and make a new `<img>` for each row scrolled in, and a revoked blob URL never loads in a new `<img>`. Reproduced live in Card view: after Delete on Gen 1, tiles #1-#8 scrolled away and back read `naturalWidth` 0, while the same tiles' `<img>` still on screen before the scroll kept showing (already decoded). An open detail screen had the same fault on its next panel remount (a tab switch), for its artwork and shiny images.

- **A clear forgets a path; it does not revoke.** `ImageMemory.forget`/`forgetAll` drop the path, so the next read misses, goes to the store or the network and makes a new URL; the URL already handed out stays live. `imagePathOf` answers `null` for it, as before (Card view's `contentBounds` then keys by URL).
- **Revoking happens in two places.** Budget pressure (`makeRoom`) revokes the least recently used budgeted image, a forgotten one in its plain recency place, with no "forgotten first" rule: that would bring back the broken portrait whenever a few large loads follow a clear. `dispose`, called from the plugin's `onunload`, revokes everything still live.
- **The cost is memory, bounded and freed at unload.** A forgotten sprite (a few KB) stays live until unload: a few MB after a full `clearAll` over every generation, again per further clear. Forgotten budgeted images stay inside the 16 MB budget.
- **Open leaves still show pre-Refresh data until they reload.** That was already true of every other row field (types, stats); the images now behave the same. Reloading open leaves after a Refresh is a separate question, not decided here.

**Decision:** a cache clear forgets image paths and never revokes a URL; only `ImageMemory`'s budget and its `dispose` at plugin unload revoke.

**Rejected:** the repository reporting the image paths a clear dropped and each leaf's `PokedexLoadState` rebuilding those rows. It adds a seam from the repository to every leaf, and for Delete the rebuild goes through `getRowsForIds`, which fetches and re-stores the generation the user just deleted.

**Reopen when** a forgotten URL's memory matters (repeated clears measured to grow memory beyond a few MB on a phone), or open leaves start reloading their rows after a clear anyway, which would let a clear revoke once the reload has replaced every row's URL.

**Note (2026-12-25, #95):** Card view's `contentBounds` no longer keys by URL after a clear: `Sprite.svelte` keys it by the sprite's cache path, taken from the Pokémon's id.

**Note (2026-12-25, #97):** table rows no longer hold a sprite URL, so a reload replaces none. `Sprite.svelte` and the detail portrait ask by id and keep the URL while they are drawn, which is what a revoke would still break.

**Note (2026-12-25, #107):** Settings' Clear images (`clearAll`) is the only clear left, and the decision stands for it. The points above about Delete, Refresh, `clearRange` and reloading rows no longer apply: a row holds no image, and its data can't go stale while the plugin runs.
