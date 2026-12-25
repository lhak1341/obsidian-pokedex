# Images load when shown and are stored as viewed

Supersedes [ADR-0006](0006-clearRange-cant-reach-cross-generation-variants.md), [ADR-0010](0010-per-species-cache-footprint-stays-two-questions.md) and [ADR-0029](0029-stored-images-keep-their-own-write.md).

Settings used to have a Cache, a Refresh and a Delete button for each generation, with a count of how much of it was stored. They made sense while a Pokémon's data had to be downloaded. They needed a second way to write images, a rule for what "cached" means, a rule for what each Delete removes, and an answer for regional forms, whose generation is not their base Pokémon's. With the data in the plugin (ADR-0031), only images are left to store, and full offline use is not a goal.

**Decision:** an image is asked for when a screen that uses it is drawn, and stored on the device then. Nothing downloads images for a screen nobody has opened. A detail screen asks for its shiny images along with the normal ones, so the Shiny toggle answers at once.

- **An image holds nothing up.** A row, tile or detail screen is drawn whole without its images. One that fails raises no Notice and is asked for again the next time it is drawn. Its space stays empty, or shows what CONTEXT.md "Image set" says stands in for it.
- **One control: Clear images.** It removes sprites, artwork and item images together, never by generation, and revokes no image URL (ADR-0028), so pictures on screen stay. A sprite drawn afterwards is downloaded again, or its space stays empty offline.
- **Existing images are kept.** The database, its version number and every image key are what 0.6.0 used, so nobody downloads an image again, and 0.6.0 can still open the store. The PokeAPI records that older versions stored beside the images are deleted at each start (`PokedexRepository.removeOldRecords`): every key that doesn't end in `.png`.

**Consequences:** a Pokémon never viewed has no pictures offline. Someone who used Cache to prepare a generation loses that, and is told by the README and the release notes, not in the app. Images of regional forms stored by name before 2026-12-10 are read by nothing, and count in the size Settings shows until Clear images.

**Rejected:**

- **A "Download all images" button.** It still needs progress, cancelling, a stored count and failure handling, which is most of what the old buttons cost. All artwork, normal and shiny, is roughly 260 MB (estimated from ADR-0021's 124 KB an image, not measured).
- **Loading every sprite in the background.** Over a thousand requests on a first open, for rows most people never scroll to.
- **Keeping the buttons per generation, for images only.** It keeps the most code.
- **Starting from an empty database.** Slightly less code, but everyone would download their images again.

**Measured** (test vault, desktop, 2026-12-25): a store of 2,872 old records and 2,046 images lost every record within 0.7 s of the plugin starting and kept every image byte for byte. On a copy of that size the deletion took 0.4 s and its longest frame was 21 ms; with nothing to delete it took 11 ms. A phone is not measured yet.

**Reopen when** the deletion freezes a phone for more than 290 ms while the table opens (then it waits until the table has loaded), or users ask to prepare images for offline use.
