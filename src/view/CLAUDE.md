# src/view

The Svelte components, view-state classes, and table/detail-screen UI. CONTEXT.md defines the capitalised terms used here and the ADRs hold the measurements; this file holds the rules.

## State and data

- Every path in `PokedexLoadState` that hands back state crosses both guards, and a new path must too: the generation scope applies by what each list holds: `admit()` to rows (`retry()` once merged a disabled generation's Alolan Rattata into the table), `includesFailedId` to failed base ids, `admitDropped` to dropped forms (by the form's own generation); and `isCurrent(loadNumber)` drops what a load superseded by `setScope` still hands back. `onUpdate` hands a new `rows` array only when the rows changed, at most once per `UPDATE_INTERVAL_MS`: each update re-runs every `BrowseScreen` derived, and one per callback took a cached load from 1.85 s to 24 s. `PokedexApp` holds the snapshot in `$state.raw`, since a deep `$state` wraps every assignment in a new proxy.
- Generation-tagged data is scoped once, by `scopeToActiveGen` (`scopedRows` in `BrowseScreen`, `scopedEntry` in `DetailScreen`), a Mega form's abilities, typing and stats by `scopeMegaForm`, and the Chain members' typing by `scopeChainMembers`. A new reader takes the scoped `ActiveGenRow`, never `PokedexTableRow`; it has no `*AllGens` field, so an unscoped read fails typecheck. The one exception is a Team (CONTEXT.md): it is judged at its own generation, never Active Gen's, so the Team screen takes unscoped rows and `utils/teamAnalysis.ts` (through `teamRoster.ts`) resolves them at the team's generation, never through `scopeToActiveGen`, whose per-row memo keeps one generation and would rescope and redraw all of browse.
- Saved preferences have one holder, never a local copy. A new saved field goes in `ViewSettings` (the settings tab changes it) or `LocalPreferenceValues` (a screen changes it in place: favourites, both Fields selections, layout and Card size per width class), never on `PluginSettings` itself. The second kind lives in `PokedexPlugin.preferences`, shared by every leaf (ADR-0012); `PokedexApp` mirrors it as `prefs` and writes through it. A `$state` seeded once through `untrack` suits view state only: for anything saved, two leaves then save over each other.
- Favourites: the single-Pokémon views (detail screen, tap panel) draw `FavoriteToggle.svelte`. Lists only mark them (`FavoriteMark.svelte` in the table, an accent outline in Card view) and toggle through `view/favoriteMenu.ts`, the Pokémon menu, whose Team items (and the detail screen's team button) never star anything (ADR-0017).
- Every open leaf mounts its own app, so a `window`/`document` listener fires once per leaf, background tabs included. Keys go through Leaf hotkeys (eslint rejects any other keydown listener); any other global listener must check the event is its own leaf's.

## What mounts, hides and remounts

- A settings change never remounts: `PokedexView.refresh()` hands the app a settings copy (`applySettings`), and only a new generation scope reloads rows, in place. So `onDestroy` runs only when the view closes (the leaf closes, or its tab shows a note: stepping back builds a new `PokedexView`, so state a history entry needs lives on the plugin, as `teamRenames` does) or `onOpen` fires again.
- `BrowseScreen` stays mounted under `display:none` while the detail screen shows, and every size read inside it then gets 0. So a size read or frame wait goes through `view/viewportWatch.ts` (`watchViewport`, `watchLayout`, `watchSize`, `nextFrame(el)`), which never reads while hidden. An "after unmount" bug needs the view swapped to show (`docs/live-verification.md`).
- Every detail panel remounts on each prev/next load and on each phone or rail tab switch. State a panel must keep across Pokémon lives in `DetailScreen` and reaches it as a prop (`RememberedTabs`, `selectedTab`).
- A browse layout mounts afresh on each switch (ADR-0025), so what the table measured lives in BrowseScreen's `TableMemory`, which only `TableGrid` reads or writes.
- Elements come from context or the element itself, never from globals, a class name or `parentElement`: frames and viewport height from the element's own window (`windowOf`; eslint fails a global read), the scroller from `getScroller()`, a screen's positioning root from `getScreenRoot()` (each screen calls `provideScreenRoot`; Info popovers throw outside one).
- A popover or hover preview has room only inside the scroller, which clips it (CONTEXT.md "Visible band"). Where each box goes is `utils/overlayPosition.ts`, fed by `measureOverlay`.
- An Info target is a `role="button"` span that swallows the tap it pins on, so it can't sit inside a pick button: give the row its pick button and the target a sibling icon (`TeamAbilityPicker`), or keep only its hover on a name the row picks with (`MoveTable`'s `nameTarget`).

## Widths, bands and scrolling

- Write a leaf width as a leaf width. JS reads a `ResizeObserver` on the leaf; CSS reads the same leaf as the `pane` container, so the query is `@container pane (width < N)` with N a named constant in `detailBand.ts`, never converted to an inner container's width (`paneBreakpoint.test.ts`). A component that must fit its own width, which the bands make non-monotonic in the leaf's, queries its own container and is listed in that test's `COMPONENT_WIDTH_CONTAINERS`; `capture` takes its widths from `CAPTURE_WIDTHS` (ADR-0018).
- The detail screen's three bands are a JS branch (`DetailScreen`'s `band` prop), since their tab sets differ; each group is a `{#snippet}` every branch renders, so a panel is written once. The phone band (below 760) is wider than the Narrow pane (below 600): a 600-759px leaf browses wide but shows the phone detail screen (why: `detailBand.ts`).
- A sticky child of `.pokedex-view` (the scroller) sticks at its padding edge, so rows show through the `--lk-space-4` above it: stick at `calc(-1 * var(--lk-space-4))` and fill that band (`.detail-tabs-bar`), with the header stacked above the bar. The bottom padding adds `--view-bottom-spacing`, which already clears Obsidian's floating phone nav bar.
- Some blocks have no room left at phone width, so an addition needs a cut or another home. At a 390px leaf the Narrow pane's second FilterBar row (Filters, Fields, layout toggle) is full, so a browse control goes on the result-count row (Card size, the Teams button), which is near full too (a labelled Teams button wrapped the count). At a 366px leaf the Team defence table, with seven members, fills its 295px exactly.
- Content swapped in place in the scroller moves `scrollTop`. A tab or method switch can shrink the page, and the clamp moves the control from under the finger: in the phone band keep a scroller viewport of room (`MoveBrowser`'s `.move-list`; from 760 it showed as empty card). A screen swapped out and back (the Team move picker's sheet) saves `scrollTop` in the handler before the swap: an effect reads it after (17.5 for 120).

## Browse layouts

- `BrowseScreen.svelte` owns the filters (search included) and one `SortState`, and gives `TableGrid.svelte` or `CardGrid.svelte` the same `visibleRows`. A layout owns only its drawing and sorts through `nextSort`.
- Both layouts draw a window of their rows (ADR-0016, ADR-0019), so spacers must stay exact:
  - Table: every row is one height, so a cell never wraps or grows taller than the sprite. Every content-sized column needs a score in `tableWidestRows` (`utils/tableColumns.ts`), or its width changes as rows scroll in; a text Field is scored by its `render` automatically.
  - Card view: a new per-tile height difference must reach `isTallCardRow`. Its derivations are pure, in `utils/cardView.ts`.
  - A Card size or Grid density change keeps the top row in place through `keepTopRow` (CONTEXT.md "Top row anchor"), with the layout's own row arithmetic (`tableRowTop`, `cardRowTop`). A layout switch keeps only the scroller's offset.
  - A live probe sees only the slice: scroll a tile into view before probing `.card-tile`; under `tbody tr`, `tr[data-index]` is a real row and `tr.gap` a spacer, plus the widest rows.
- Fields (`utils/fields.ts`, `FIELDS`) are text Fields (`{ render, title? }`, called with the Active Gen) or `{ custom }` Fields a layout draws itself (held items, EV yield). A value that only needs Active Gen scoping is a text Field. Typecheck names every piece a new one lacks: a custom Field's branches in `TableGrid`, `tableWidestRows` and `CardPanel` (`unhandledCustomCell`), and a sortable Field's case in `tileSortValue` ("lacks ending return statement", ADR-0023). A text Field sorts when it has `sortBy`, the raw number its `render` formats.

## Testing

- Vitest has no Svelte plugin or jsdom (ADR-0003), so a `.svelte.ts` rune module can't be tested. Put the branching in `utils/` (`infoPopoverPin.ts`, `pressHold.ts`), and give a DOM-bound module its DOM piece as a parameter so a test passes a fake: `resolvePortraitScale(…, measure)`, `settleEvolutionLayout(…, read, apply)`, `keepTopRow` (`fakeScrollList`), the `watch*` functions, and the press bindings' `PressWatch` and `openMenu` (fakes in `view/__fixtures__/`; they stay two bindings, ADR-0013).
- Tests stub `ResizeObserver` with `vi.stubGlobal`, and a global `requestAnimationFrame` that throws, since frames come from the element's own window.
- An async settle loop that an event starts takes a run counter so a newer event stops the older run, and a superseded unsettled run's target carries to the newer one (two Card size loops once scrolled toward their own anchors in turn, 55px off).

## PokeAPI-driven rendering

- PokeAPI images do not place or scale their content consistently in the canvas, so a layout that frames one tightly sizes and centres it by its alpha bbox (`contentBounds`/`contentScale`, `imageBounds.ts`). Shiny artwork crops up to 31% tighter than non-shiny for ~46 of 97 Mega species, and 96px sprites sit off-centre (centring the canvas clipped Venusaur and Charizard in a tile). Treat "this sprite looks bigger/smaller" as a bbox scan of the whole variety group before assuming a plugin bug.
- A PokeAPI name is a slug, not display text. CSS `text-transform: capitalize` suits a one-word Pokémon name only (an ability read "Thick-Fat"); text outside the styled DOM (a `Menu` title, a `Notice`) takes `pokemonNameText` for a Pokémon (the team menu once read "New team with bulbasaur"), and any other slug takes `formatItemName`, which splits on `/-+/` and skips empty words: `verdant-cavern--trial-site-area`'s doubled hyphen once threw and stopped the whole table.

## Table layout

- Two grid items in one area, or spanning the same tracks, never make room for each other, so they overlap only for data that narrows those tracks (StatBars' "Total"/"318" on Bulbasaur). Give each item its own track, and live-check the narrowest data.
- A percentage column width with a minimum floor needs `table-layout: auto`, a plain `width: N%` on `<col>` and a real `min-width` on the `<th>` (`TableGrid.svelte`). `fixed` silently ignores `min-width`/`max-width` and `max()`/`calc()` on `<col>`. `text-overflow: ellipsis` collapses the min-content width that holds the floor (`overflow: hidden` alone does not); a second line can still ellipsize with `display: block; width: 0; min-width: 100%` (`.form-line`).
- Adding or removing an element in any cell lays out the whole auto table again (65–90 ms at 4× for one 5px dot). Draw per-row markers on every row and show them by class with `visibility` (`markedName`, ADR-0017).
- Under `border-collapse` a row's height takes half of each border it shares, so the first and last rows differ. Measure row height as the distance between two interior rows' tops, and give a spacer the rows' own border (`tableRowMetrics`, ADR-0019).
- A `<tr>`/`<td>` can take `height: 0` (with `position: relative; overflow: visible` on the `td`) and still show absolutely positioned content: `MoveTable`'s evolution-level divider.
- `stroke-dasharray` with a dash shorter than `stroke-width` plus `stroke-linecap: round` (EvolutionTree's connector) renders pill-shaped blobs, not circles. CSS gradients and dashed borders cannot reproduce it: reuse a real inline `<svg><line>`.

## Live verification

Read `docs/live-verification.md` before driving the running plugin through `obsidian eval`: remounting, faking I/O, selectors, Info popover events, fixtures, A/B proofs, phone-width overlays.
