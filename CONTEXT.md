# Domain glossary

## Generation fallback

The rule "scope to the currently Active Gen's data, fall back to the latest supported generation's data when Active Gen predates this entry" (e.g. viewing a Gen 4 mon with Active Gen set to Gen 3, which has no data for it at all).

Implemented once as `resolveTabsForGen` (`src/utils/generationFallback.ts`, tested), which returns the tabs, the generation they came from (`gen`, null when none has data) and the caller's Remembered tab resolved to a selection. The move tabs (`resolveMoveView`) and the flavor-text tabs (`FlavorTextPanel`) use it; only the move heading names the generation shown (`Moves (G4 · no G3 data)`).

Not the same rule as `resolveDatedStats` in `src/utils/stats.ts` (base stats and EV yield, see "Active Gen scoping"), despite the similar English description: that one starts from today's value and goes *back*, per stat, to the earliest older value PokeAPI dates at or after the Active Gen. It has no tabs and always finds a value, so it stays a separate implementation.

## Remembered tab

A tab choice kept across navigation and Active Gen switches (move version, move method, flavor-text version). Navigation here is a move between Pokémon on the detail screen (prev/next, the evolution chain, Quick Search), plus a band or detail tab switch; a return to the list resets the choices, as it does the detail tab. `DetailScreen` owns the keys (`RememberedTabs`, `src/utils/generationFallback.ts`) because `MoveBrowser` and `FlavorTextPanel` are unmounted on each of those moves; the panels only resolve them and report a pick. A view shows the remembered tab when it has it, else its first tab; the choice itself is never overwritten, so a later view that has the tab again shows it again. `pickRemembered` in `src/utils/generationFallback.ts`, used by `resolveTabsForGen` and by `resolveMoveView` for move method tabs, the one Remembered tab with no Generation fallback (Champions teaches only by Train, so it opens there whatever is remembered).

## Quick jump

A small always-visible search box (FilterBar's main search input, QuickSearch on the detail screen; TeamQuickAdd on the Team screen adds its pick to the team instead) that offers a live dropdown of up to 8 matching Pokemon, navigable with Up/Down/Enter, focused with Cmd/Ctrl+Shift+L while the Pokédex tab is the active one (a Leaf hotkey). Distinct from the browse table's own live filtering (`filters.search`) — quick jump is a fast way to jump straight into a result's detail page, not the table's row filter, even on FilterBar where both live in the same input.

Matching and Up/Down/Enter are `src/utils/quickJump.ts` (tested). Every box shares one dropdown, `createQuickJumpDropdown` (`src/view/quickJumpDropdown.svelte.ts`), and its callers differ only in their search text and their select and Escape callbacks (why: that file's header).

## Family search

A modifier of the browse table's search: with it on, the search also shows every member of each match's evolution line, so "pika" shows Pichu, Pikachu, Raichu and Alolan Raichu, and "eevee" all nine. Turned on by the DNA button inside FilterBar's search box, left of the favourites asterisk; it is `PokedexFilters.familySearch`, so Clear filters turns it off, and it is not a filter group (it narrows nothing by itself, and Filters (n) does not count it). With the favourites asterisk on as well, each favourite the search names (every favourite, for an empty search) also brings its whole line, so the two buttons together show your favourites and their evolution lines; the other filters still apply. Quick jump's dropdown still lists name and number matches only. The rows only a line brought in are drawn dimmed (the table mutes their text and sprite, Card view fades the tile) and the result count names how many ("4 of 1082 Pokemon · 3 from evolution lines").

An evolution line is a PokeAPI evolution chain: rows sharing `evolutionChainId` (`PokedexTableRow`, read by `toTableRow` from `species.evolution_chain.url`, so no extra fetch). It is species-wide, so a form whose own line differs still joins its species' chain: "sirfetch" also shows plain Farfetch'd, and "persian" every Meowth. The lines come from every row the search matches before any other filter runs, so a match another filter hides still brings its line (Pikachu under a Gen 2 filter keeps Pichu). `searchPredicate` and `familyOnlyIds` (`src/utils/filterPokemon.ts`, tested).

## Typo tolerance

The search's fallback when no Pokémon matches by name or number: names within a few typos of the query match instead ("gyrados" finds Gyarados, "dragonight" Dragonite). A typo is a letter missing, extra or wrong, or two neighbours swapped, counted against any run of letters in the display name, so a half-typed name with a typo ("gyrad") still matches. A query allows none below five letters, one up to seven and two from eight, and none at all with a digit (a dex number) or as a type word (Type suggestion: "water" fell back to Caterpie and Wattrel). Only a fallback: while any name matches exactly no near miss is added, so "chari" shows Charizard and never Charmander. Always on, in the table's search (Family search expands a near miss's line too) and Quick jump, which lists the closest first. The same distance and allowance pick the single suggestion for an unknown Team member, move or ability, the closest name and, of equals, the one nearest in length ("meoth" offers Meowth, not Venomoth); a move or ability under five letters gets none, and nor does one closest to a name two abilities share (a bare "As One"). `typoDistance` and `typoAllowance` (`src/utils/typoMatch.ts`), `typoMatches` for the search and `closestName` for the suggestions; all tested.

## Type suggestion

The Quick jump dropdown's first entry when FilterBar's search names a type exactly ("dark", any case): "Filter" and that type's badge. Picking it (click, or Enter while it is the active entry) turns on that Type filter chip and clears the search, since a search left at "dark" would still require "dark" in the name and leave only Darkrai. Exact only, because type words are inside names (Darkrai, Rockruff, Steelix, Dragonite): those still match as Pokémon below the suggestion. No suggestion for a type the Type filter already holds or does not offer (Offered types), nor on the detail screen's QuickSearch, which has no Type filter. `suggestedType` and `quickJumpItems` (`src/utils/quickJump.ts`, tested).

## Offered types

The types the Type filter shows as chips, and so the only ones the Type suggestion offers. Dark and Steel date from Gen 2, Fairy from Gen 6, the rest from Gen 1 (`TYPE_INTRODUCED_GEN`, `src/data/constants.ts`). A type is hidden only when it is newer than the Active Gen and newer than every enabled generation, since a later Pokémon keeps its oldest typing: at Active Gen 3 with every generation enabled the Fairy chip stays and finds only the later Pokémon, while with Gens 1-3 enabled it goes. A selected type that stops being offered keeps its chip, still selected, until the user turns it off, and the filter keeps applying and counting meanwhile: nothing clears it on its own. Typo tolerance still treats every type word as one, so "steel" in a Gen 1-only list suggests nothing and does not fall back to Seel. `offeredTypes` in `src/utils/typing.ts` (tested); `BrowseScreen` hands FilterBar the result as `typeOptions`.

## Leaf hotkeys

The keys a Pokédex tab answers: `[`/`]` step its View history, ←/→ step to the adjacent Pokémon on the detail screen, and Cmd/Ctrl+Shift+L focuses the showing screen's Quick jump box. Only the active Pokédex tab answers; in every other tab, a note included, the key is left to Obsidian. The plain keys don't fire while typing in an input or with Cmd/Ctrl held (Mod+`[`/`]` are Obsidian's own back/forward). Distinct from Quick jump's Up/Down/Enter/Escape, which are the search box's own handlers.

Each leaf has one keydown listener, `PokedexView`'s, on `window` in the capture phase (why: its comment). It asks `resolveLeafHotkey` (`src/utils/leafHotkeys.ts`, tested) for a command; an event it returns nothing for, or whose handler did nothing (an arrow at either end of the dex), is left untouched. History steps go to the leaf's own history; `adjacent` and `focusSearch` go to the view's `LeafCommandRegistry`, where DetailScreen and each screen's search box register, so only the showing screen answers. eslint fails any other keydown listener on the window or document, and `leafHotkeyListener.test.ts` fails if `PokedexView`'s goes.

## Evolution requirement

The human-readable description of what triggers a node's own evolution (e.g. "Lv. 16", "Thunder Stone", "Trade (metal coat)", "Lv. 30 (Female)") — shown as the method line on `EvolutionChain.svelte`'s card for that node.

Computed by `describeEvolutionRequirement` (`src/data/normalize.ts`, tested in `normalize.test.ts`): a priority-ordered base label (level before item before happiness, and so on) with physical stats, trade, gender and time of day layered on in a fixed order (why trade with a held item overrides: the function's comment).

## View history

The back/forward record of the screens a Pokédex tab has shown: the table and each Pokemon viewed. It is the tab's own navigation history in Obsidian, the same one that holds the notes the tab showed before, so Obsidian's back/forward (the mobile navigation bar, the tab header arrows, mouse back buttons) and `[`/`]` all step through it. Distinct from Quick jump: quick jump searches and jumps into a result, view history steps through screens already shown.

Every Pokemon shown is an entry, including prev/next in dex order. "Back to list" adds a table entry rather than stepping back, so back from the table returns to the last Pokemon. Showing anything new drops the forward entries, as in a browser. Stepping back to the table restores its scroll position; stepping to a Pokemon opens it at the top. The screen and Pokemon are also what a restarted Obsidian reopens the tab on.

Implemented by `PokedexView`: `navigation = true` (without it Obsidian records no history), `getState`/`setState` carry a `NavRecord` (`{ screen, pokemonId }`, vetted by `parseNavRecord`), and back/forward replay an entry into `setState` on the same live view, so filters and the table's scroll survive. The screen and its scroll instruction are `DetailNavigationState` (DOM-free, tested), owned by the view so a settings change keeps the screen. A step that leaves the Pokédex for a note and comes back builds a new view, so filters and scroll survive only steps between Pokédex screens. Mouse back/forward buttons need no wiring (probed live).

## Variety toggle

The detail screen's Mega/Gigantamax display state: which variety (if any) is currently shown in place of the base species, and the session-lifetime cache of forms already fetched. In-game, Mega and Gigantamax/Dynamax are mutually exclusive on the same Pokemon — selecting one always deactivates the other, even for a species (e.g. Venusaur) with both available to toggle independently.

Implemented as `VarietyToggleState` (`src/view/VarietyToggleState.ts`, tested), a plain class `DetailScreen` mirrors. A change of Pokémon clears the selection, never the form cache (a variety key such as `charizard-mega-x` is globally unique). A cached generation has every form stored ahead (`cacheRange`, "Entry load"); otherwise the form is fetched on the click. A failed load clears the selection and reports it, so a selected badge always means its form loaded and one more click retries; a failure that a newer click, a switch to the other form or a deselect has superseded is dropped silently. A Gigantamax form changes only the portrait, never types, stats or abilities (verified live, Gengar vs. gengar-gmax), so the portrait and the rest read two different priority chains on purpose (see `DetailScreen.svelte`'s `portraitUri`).

## Evolution stage

How many evolution stages a row's family has (`evolutionStages`: 0 = none, 1, 2+) and whether nothing evolves from that row (`isFinalStage`, the "Last Stage" trait). Both are judged **per form**, not per species: only the evolution routes that row's own form can actually take count. Plain Kanto Farfetch'd, Mr. Mime, Qwilfish, Corsola and Linoone are final (their only evolution is Galarian/Hisuian-gated), while the Galarian rows keep theirs. `evolutionStages` is still a whole-family depth, not "stages remaining": a branch off the same parent stays open (Flapple reads 2 because of Applin's Dipplin -> Hydrapple line), only a branch gated on another regional form closes.

Two sources, in this order, read by `toTableRow` in `src/data/normalize.ts`:
- `EVOLUTION_STAGE_OVERRIDES` (`evolutionStageOverrides.json`, keyed by `pokemon.name`): only the rows whose own form differs from their species.
- `EVOLUTION_STAGES` / `IS_FINAL_EVOLUTION_STAGE`, indexed by species id: every other row, including regional rows with no gating (Alolan Rattata).

All three are written by one pass of `scripts/generate-evolution-stages.ts`, which calls `evolutionReachByForm` (`normalize.ts`) so the rule is unit-tested offline. Only a gate on a form in `REGIONAL_FORMS` counts. A gate on a cosmetic form (Deerling's seasons, Shellos' sea, Basculin's white stripe) is treated as open to every form, same filter as `inferAncestorFormSuffix`.

Raw chains pass through `canonicalizeEvolutionChain` first, so every reader uses `base_form`/`evolved_form` whatever PokeAPI calls them now (`src/data/CLAUDE.md`, "Evolution chains and forms").

## Evolution layout

How the detail screen's evolution tree draws one chain in the width it has: compact (phone) cards or full-size ones, a node's final evolutions two to a row (paired branches, see `canPairBranches`), every compact label split onto two lines or none, and the stage widths and method/badge heights every card reserves so siblings and labels line up. Compact cards are forced on the phone band; elsewhere the tree falls back to them when the full-size chain doesn't fit one row.

Decided by `settleEvolutionLayout` (`src/utils/evolutionLayout.ts`, tested partly on readings captured live), a read-decide-apply loop `EvolutionTree.svelte` runs until a reading changes nothing. The full-size width is read only while full-size cards show and kept while compact ones do, so the choice never flips back and forth; a newer run (another chain, sprites arriving, a resize) stops an older one.

## Active Gen scoping

Generation-tagged data (abilities, typing, base stats, EV yield, wild held items, capture locations) is stored for every supported generation and shown for the Active Gen only. One step does the scoping: `scopeToActiveGen(row, activeGen)` in `src/utils/activeGenScope.ts`, which turns a row into an **Active Gen row**. A Mega form is not a row, so `scopeMegaForm` does the same for its abilities, typing and stats, and `scopeChainMembers` for the Chain members' typing.

Capture locations are formatted by one module, `describeEncounters` (`src/utils/encounters.ts`), which returns everything the UI shows from the scoped list. Its `showRegion` is the one rule for "a line needs its region header": more than one distinct region, not merely more than one line (a wild line and a trade line in one region need none).

Base stats and EV yield change rarely, and PokeAPI dates each change (`past_stats`): an entry names the last generation its values held in and lists only the stats that changed. Per stat, the Active Gen takes the entry with the earliest generation at or after it, else today's value (`resolveDatedStats`, `src/utils/stats.ts`). So a generation older than the data shows the oldest known values: Gens 1 and 2 show six stats (PokeAPI's Gen 1 Special entry is ignored) and the Gen 3 EV yields, and a Mega form below Gen 6 its Gen 6 ones. The one hand-kept correction is `WRONG_PAST_EV_YIELDS` (`src/data/constants.ts`): six Pokémon whose past EV yields PokeAPI has wrong (Raichu read as yielding nothing before Gen 6), which keep today's yield in every generation.

Typing follows the same dating (`past_types`), except that an entry is the whole typing: the Active Gen takes the entry with the earliest generation at or after it, else today's typing (`resolveDatedTypes`, `src/utils/typing.ts`). So Clefairy is Normal through Gen 5 and Magnemite pure Electric in Gen 1, while a newer Pokémon or form keeps its oldest known typing: Sylveon and Mega Gardevoir are Fairy at Active Gen 3. It reaches every place a Pokémon's typing is drawn or filtered: detail badges and accent colour, Type column, Card view, evolution cards, Mega forms and the Type filter. A move's type is not part of it (Shown game). An old typing carries no marker.

Abilities follow the same dating (`past_abilities`), per slot, as stats go per stat: an entry lists only the slots that changed, and the Active Gen takes for each slot the entry with the earliest generation at or after it, else today's ability; a null ability means the slot was empty then, so it is left out (`resolveDatedAbilities`, `src/utils/abilities.ts`). So Gengar has Levitate through Gen 6, Clefairy has no second ability through Gen 3, and a hidden ability is absent before Gen 5 where PokeAPI dates it (nearly every Pokémon; 21 from before Gen 5 had no such entry in PokeAPI as served 2026-12, Zapdos among them, and keep theirs, since no rule hides them). Gens 1 and 2 show the Gen 3 abilities, and a newer Pokémon or form keeps its oldest known ones, hidden one included: Sylveon keeps Pixilate at Active Gen 3. It reaches the Abilities panel, the Ability filter, its list and the Compound Eyes and Pickup Quirks, which all read the one scoped list. The Ability filter lists the abilities the enabled generations' Pokémon have at the Active Gen, plus any selected one, which keeps its chip until turned off (`offeredAbilities`, `src/utils/abilityOptions.ts`). An old ability carries no marker, and its description stays today's.

Not the same as Generation fallback: that rule picks a different generation's tabs when the Active Gen has no data. Held items and capture locations are only filtered, so they can come out empty.

## Active Gen row

A row scoped to the Active Gen (`ActiveGenRow`, or `ActiveGen<T>` for a `PokedexEntry`): `abilities`, `types`, `stats`, `evYield`, `heldItems` and `encounterLocations` in place of the `*AllGens` fields, holding the Active Gen's values only. It has no `*AllGens` field, so a layout, Field, filter or sort that reads unscoped data fails typecheck. The browse screen scopes its rows once (`scopedRows` in `BrowseScreen.svelte`) and the table, Card view, Fields, Quirks, Traits, filter and sort all take Active Gen rows; the detail page scopes its entry once (`scopedEntry`). Memoized per source row, so the same row at the same Active Gen is the same object across streamed updates.


## Shown game

The version group whose moves the move table shows: its selected game tab, after Generation fallback (`resolveMoveView`'s `shownGen` names its generation). Data that belongs to a move row follows the Shown game, not Active Gen, because a move's values can change mid-generation (Platinum, Let's Go): the Category column (shown from Gen 4) and the move's type, power, accuracy and PP as they were in that game. Data that belongs to the Pokémon (typing, abilities, stats, EV yield) follows Active Gen. So switching the move table to another game tab changes the move rows' era and nothing else on the page. `resolveMoveView` (`src/utils/moveRows.ts`) resolves each row's values for the Shown game, through `resolveMoveForGame`, and `MoveBrowser` only draws them.

## Move category

Whether a move is Physical, Special or Status. From Gen 4 each move has its own category; through Gen 3 a damaging move's category followed its type, so the move table shows Category only when the Shown game is Gen 4 or later. A Category exception is a game whose category for a move differs from PokeAPI's current one (Water Shuriken in X/Y and OR/AS, four moves in the Legends games); for the Legends moves it also gives that game's power.

## Filter group

One of the eight groups the browse screen's FilterBar draws as a rail segment (or, on a Narrow pane, a section of the inline Filters panel): Type, Gen, Ability, Stats, Rarity, EV, Traits, Quirks, in `FILTER_GROUP_KEYS` order (`src/utils/filterGroups.ts`). Search and the favourites toggle are filters but not groups. Each group has a predicate (`GROUP_MATCHES`, `filterPokemon.ts`), a count (its badge; Stats has none) and its chrome (`GROUP_CHROME` in `FilterBar.svelte`), each a `Record` over the group's key, so a new group fails typecheck until it has all three (ADR-0027). Filters (n) counts the active groups.

## Quirk and Trait

The two checkbox groups in FilterBar. Each option is one entry in `src/utils/quirksAndTraits.ts` (`QUIRKS`, `TRAITS`) carrying its key, label, icon and `matches(row)` predicate, so an option cannot exist without its predicate. `filterPokemon` only decides how a selection combines: **Quirks** are OR'd (a personal shortlist that can overlap on one Pokemon: "pickup OR holds an item"), **Traits** are AND'd (independent yes/no properties of the Pokemon: "Baby AND Fossil"). Each takes an Active Gen row, so `held-item` sees only the Active Gen's items. A selected key with no entry matches nothing. `quirksAndTraits.test.ts` fails if an entry has no fixture row that matches it.


## Entry load

What opening one Pokemon's detail screen loads, in order: the core (pokemon, species, sprite, a regional form's own text), then the move pool and the extras side by side (large images in the chosen render, the evolution chain with its variety ids), then the chain members' pokemon and sprites. Defined once, as `PokedexRepository.loadEntry`. It runs two ways, and only the images differ. `DetailLoadState.load` holds them as blob URLs and gets each stage through a callback. `cacheRange` (the settings "Cache" action) writes their bytes to the store and makes no URL. So a cached generation opens every detail screen with no network (ADR-0010 addendum). Its Settings status counts a dex id as cached once every row it produces, regional forms included, has its core and its large image stored; a run that left some uncached says how many in its Notice. The two count different things: the status counts dex ids, the Notice counts entries (a Pokémon or a regional form, one each, as a Missing entry is counted), so "2 couldn't be cached" can sit beside "150/151" when one dex id lost two forms. `cacheRange` also stores each species' Mega and Gigantamax forms after its Entry load (`storeVarietyForms`), so the Variety toggle works offline too; they are not part of the Entry load, since a detail open leaves them to the toggle's click. A Sprite style switch re-runs only the extras stage, `loadEntryExtras`, the same one `loadEntry` runs after the core. Ability and held-item descriptions load on hover and are not part of it.

## Missing entry

An entry the browse table's load meant to show and doesn't: a Pokémon whose fetch failed outright, or a Dropped form, each counted only when its own generation is enabled. The failure banner, its Retry and the load Notices count missing entries, one each, never rows. Retry hands them back to the repository, which answers with the rows that came back and what is still missing; a Pokémon asked for again only for its dropped form never becomes missing itself, since its row is still shown.

## Regional form

A regional variety of a species shown as a row of its own beside its base Pokémon: Alolan Rattata beside Rattata. It has its own generation, the one that introduced it, which can lie outside its base Pokémon's dex range (Alolan Rattata is #19, in Gen 1's range, and generation 7). Which of the two places it depends on the operation: the generation filter, a Missing entry's count and Delete go by its own generation; Cache, Refresh and the Settings cache status go by its base Pokémon's range, since they reach it through that Pokémon. Mega and Gigantamax forms are not regional forms: they have no row (Variety toggle).

## Dropped form

A Regional form whose own record or sprite failed to load while its base Pokémon's row loaded: Alolan Rattata missing beside a loaded Rattata. It is a Missing entry like a Pokémon that failed outright, so the browse screen's failure banner, its Retry and the load Notices count it, but only when its own generation is enabled (Alolan Rattata counts under Gen 7, not under Rattata's Gen 1). Retrying it asks for its base Pokémon again, which brings the form back with it. A Cache run counts it among what it left uncached.

## Generation row

The Settings row for one generation: its cache status, its Cache/Refresh and Delete buttons, and its enable toggle. A Delete re-reads every Generation row, since it can evict a Regional form another row counts; a Cache or Refresh re-reads only its own.

## Chain member

One record per id in the evolution chain a detail screen shows: that Pokemon's sprite and its typing for every generation (`typesAllGens`), which `scopeChainMembers` cuts to the Active Gen's types, in slot order, so each card's badges agree with the detail page's. The Entry load's extras stage loads them after the chain (`loadEntryExtras`), by id, whatever range is browsed, so a member outside it (Pichu on Pikachu's screen while browsing Gen 1) still gets its sprite and type badges. A member that fails to load is an empty one (no sprite, no types) and does not blank the others. They travel as one record, keyed by id, from the repository to each Evolution layout card.

## Image set

The up-to-four images a Pokemon (or a Mega/Gigantamax variety) can own: `sprite`, `artwork`, `shiny`, `shiny-artwork`. `IMAGE_SET` in `src/data/imageSet.ts` is the single table mapping each cache suffix to its `RawPokemon.sprites` field and its `ImageBundle` field; `ALL_IMAGE_SUFFIXES` is derived from it, so `clearRange`'s delete side cannot miss a suffix a fetch site writes. A `Record<ImageSuffix, …>`, so a new suffix without a row fails typecheck.

`PokedexRepository` treats images one of two ways per run, an image mode picked once so no stage branches on it: held (blob URLs through `ImageMemory`, for the detail screen and the Variety toggle) or stored (bytes written to the store, no URL made, for `cacheRange`). Both apply one failure policy by an image's role. The core sprite (the Entry load's core, `entryCore`, and `getRowsForIds`) is required: a failed core sprite fails the whole id, stored or held. Every other image (the large images, a chain member's sprite, a Mega/Gigantamax form's four) is optional, each failing on its own, to `null` when held and to not stored when stored, so a chain member whose sprite alone fails keeps its types. `ImageBundle` is the fetched shape; `PortraitImageSource` (`types.ts`) is the entry-side `*DataUri` shape and is intentionally separate.

## Browse screen

The list screen: filters (search included), sort, Fields and favourites over every enabled Pokemon, drawn as the table or as Card view. The detail screen is the other screen. In code `BrowseScreen.svelte`; it was `TableScreen.svelte` before 2026-11-26 (it drew the table itself until `TableGrid` took that over), and older ADRs use that name.

## Card view

The browse screen showing each Pokemon as a card instead of a table row. Same rows, filters, sort, favourites and Active Gen scoping as the table; only the presentation differs. The table is the other layout of the same browse screen, not a separate screen.

## Card size

Card view's tile size: Small, Medium or Large (the S / M / L toggle at the right of the result count, Card view only), remembered per pane-width class like the layout. Each size sets the tile's minimum width (72, 96, 144px: four, three or two tiles at a 390px pane), the sprite's whole-number zoom (1×, 1×, 2×, so pixel art stays crisp; a sprite too big for its tile at that zoom is scaled down and smoothed), and how many stats the strip prints values under (4, 5, 6). The tile image is the sprite at every size (ADR-0021: artwork measured and declined). A size change keeps the tile at the top of the viewport in place (Top row anchor). `CARD_SIZE_SPECS` in `src/utils/cardView.ts`; `cardSizeByWidthClass` in settings.

## Top row anchor

What a re-layout of a browse layout keeps: the row at the top of the viewport stays there, at the same offset, through a Card size change (Card view) or a Grid density change (the table), though every row above it changed height. A newer change stops an older one's settling and keeps its anchor while that one is pending, so a quick S→M→L ends on the tile it started from. At the top of the list nothing is kept, and a layout switch keeps only the scroller's offset (the new layout mounts afresh). `keepTopRow` (`src/view/topRowAnchor.ts`, tested over a fake list), called with each layout's own row arithmetic (`tableRowTop`, `cardRowTop`).

## Card window

The tiles Card view actually draws: the ones in the viewport plus one viewport above and below, in whole grid rows. The rest of the list is the grid's padding, sized exactly from the two measured grid row heights (tall when a tile in the row has a form line) and the open tap panel, so the scroll offset always means the same place. Computed by `cardWindow` (`src/utils/cardView.ts`) and drawn by `CardGrid.svelte`, which hands the drawn tiles' heights to `cardRowHeights` for the two row heights; ADR-0016. The table has its own: the Table window.

## Table window

The rows the table actually draws: the ones in the viewport plus one viewport above and below (moved in steps of 16 rows), and each content-sized column's widest rows, drawn at their own places in the list so the auto table sizes every column as it would from all rows. Each run of undrawn rows is one spacer row of their exact height (every table row is one height). Computed in `src/utils/tableWindow.ts`, with each column's widest rows from `tableWidestRows` (`src/utils/tableColumns.ts`); the row height comes from the drawn rows' rects through `tableRowMetrics` (tested on readings captured live). ADR-0019.

## Narrow pane

A Pokédex pane narrower than 600px, judged by the pane's own width, not the device (a phone, a split iPad pane, a thin desktop sidebar all count). Narrow and wide panes each remember their own choice of table or Card view; a narrow pane starts in Card view, a wide one in the table. Choosing a layout in one never changes the other, so picking cards on a phone leaves the desktop's table alone.

## Fields

The pieces of per-Pokemon data the user chooses to show on the browse screen (Total, EV yield, held items, catch rate, ...). Each layout keeps its own selection (ADR-0020): the table's says which columns it draws; Card view's says what the tile draws, and offers only the Tile Fields. Card view's tap panel shows every Field, with its exact value, whatever is chosen. "Columns" was the table-only name for the same thing and is retired as the user-facing term; the menu is "Fields", and it edits the shown layout's selection. In code, `FIELDS` (`src/utils/fields.ts`) is the one list every layout reads, and the settings are `visibleFields` (the table) and `cardFields` (Card view). The list is never sorted by a Field the layout does not show (`fieldsShown`): unchoosing the table's sorted Field, or switching to the table from a sort it lacks, resets the sort to No. ascending (`sortAfterFieldsChange`). Card view shows every Field, so it sorts by any of them.

## Tile Fields

The Fields a Card view tile has room for: the six stats (the stat strip), Total (the Σ corner) and EV yield (the EV corner). Card view's Fields menu offers these only. `TILE_FIELD_KEYS` in `src/utils/fields.ts`.

## Sort value

What a Card view tile shows in its top-left corner when the list is sorted by something the tile does not otherwise show: a stat's value with its colour dot (and the strip dims the other stats), or another Field's value with its menu icon. Height and weight drop their unit and keep one decimal. Sorted by No. or Name the corner is the dex number; by Total, the Σ corner shows instead, chosen or not. `tileSortValue` in `src/utils/cardView.ts`.

## Scroll-to-top button

The round arrow button floating at the bottom right of the browse screen (table or Card view) on Obsidian mobile only, once the list is scrolled more than one screen down. A tap scrolls back to the top: smoothly, or at once under Reduce motion. It sits above the phone's floating nav bar. Desktop has none (the scrollbar and Home key do it). In `PokedexApp.svelte`, which owns the scroller.

## Info popover

The small box that explains a name: an ability, held item, move, Team role, or a type icon's type name. Hovering with a mouse previews it; a tap or click pins it open. A pinned one closes on a second tap of the same name, a tap anywhere else (which still does its own job), a scroll, or Esc; tapping another name moves it there. Distinct from a native `title` tooltip (encounters, EV yield), which stays as it is.

## Art preview

The enlarged image of a Pokemon: the table sprite's preview and the detail portrait's. With a mouse it appears on hover. On touch, the portrait's appears on press-and-hold, and the table sprite has none (tapping the row opens the detail screen). Different from an Info popover, which explains a name rather than showing art.

## Visible band

The on-screen band an Info popover or Art preview may use: the scroller's rect, within its own window. A popover with too little room below the target inside it opens above, and one that would pass its right edge slides left; an Art preview's centre is clamped into it. It ends at the scroller's edge, not the window's: a leaf in the top half of a split has a band that stops mid-window. Read by `visibleBand` (`view/domPosition.ts`); the rules are in `utils/overlayPosition.ts`.

## View settings

The settings the settings tab changes (generations, Active Gen, sprite style, fonts and the rest). Saved by `saveSettings`, which hands each open leaf a copy (`PokedexView.refresh` → `applySettings`); nothing remounts. The other half of the saved settings is the Local preferences (favourites, both Fields selections, layout and Card size per width class), which the browse and detail screens change in place and every leaf mirrors live from one shared holder (`LocalPreferences`, ADR-0012), never from a copy. In code, `ViewSettings` and `LocalPreferenceValues` (`src/data/types.ts`); `PluginSettings` is both, and only the code that owns the stored object (`main.ts`, `hydrateSettings`, `DEFAULT_SETTINGS`) takes it whole.

## Team

A named group of up to six Team members, kept as a note in the vault, one note per team. The team's name is the note's name, so renaming the note renames the team; two teams may share a name in different folders. A team has its own generation, which starts as the Active Gen at the moment the team is made and does not follow later Active Gen changes, so a Gen 1 team is still judged on Gen 1 typing and the Gen 1 type chart after Active Gen moves on. A team may also name one game of its generation (Yellow rather than Red/Blue), whose learnsets and move values its members' moves are judged on; without one, it takes its generation's first game. There can be any number of teams. A team is started empty from the Team screen's "New team", which opens it with its name ready to type, or with its first member from the Pokémon menu. A team is not Favourites: favourites stay one set (ADR-0017), and being on a team stars nothing.

## Team member

One place on a Team: a browse-screen row, so a Regional form (Alolan Rattata) is a member in its own right and a Mega or Gigantamax form is not. The same Pokémon can fill more than one place. In the note, a member is written as its PokeAPI name (`rattata-alola`), so the note can be read and edited by hand. A member from a later generation than its Team's (Lucario on a Gen 1 team) stays on the team and is flagged, not removed. A member the plugin can't show is told apart offline, by the generated Pokémon names table (`src/data/pokemonNames.json`), as one of three: an **unknown** name (misspelt, or a Pokémon newer than the table), offered the closest real name as a one-tap fix; one whose **generation is off** in settings; or one **not loaded** (offline and not cached), retried together from one Retry. None is removed unless the user takes it off: a member's card has a Remove, which offers Undo and puts the entry back as it was written. A member may also carry an ability, a held item and up to four moves, each optional, so a member with none of them is just its name. A value it couldn't have in its team's generation and game (Surf on a Red/Blue Pikachu) is kept and flagged, never removed; one whose mechanic its generation lacks (an ability on a Gen 2 team, a held item on a Gen 1 team) is kept and ignored. A move, ability or held item written in any spelling of a real one ("Thunder Bolt", "SolarBeam", "King's Rock") is that one everywhere, kept in the note as written and shown by its English name; only the user's own taps (a picker, Replace, a "Did you mean" fix) write PokeAPI names. A move or ability the generated move or ability names table (`src/data/moveNames.json`, `src/data/abilityNames.json`) doesn't know is **unknown**, told apart offline as an unknown member is, not as one it can't have, and offered the closest real one as a one-tap fix. An unknown move is never loaded, so never "couldn't load" or retried, and is left out of offence; an unknown ability's description is never loaded, and the member is judged with no ability. Held items come from the generated holdable items table (`src/data/holdableItems.json`), each dated to the generation it first exists in, so the item picker offers only the team's generation's items, and an item the table doesn't know, or one from a later generation (Covert Cloak on a Gen 4 team), is the kept-and-flagged kind. Held items are shown and checked, never analysed.

## Member card

A Team member as the Team screen draws it: its sprite, types and evolution line, why it isn't counted when it isn't (Team member), then a cell each for its ability, held item and moves, with a "+" for each move still free. A cell for something the team's generation lacks is left out (abilities before Gen 3, held items in Gen 1), and moves can be picked from Gen 3 on, once the member has loaded. An ability not written is still shown when it is the species' only one, and "Choose" when there is a choice. A cell is **flagged** when its value is unknown or one the member can't have, and its hover title always says which, even for a move whose details haven't loaded. What a card says is `memberCard` (`src/utils/teamMemberCard.ts`, tested); the Team screen draws it.

## Team edit

One change the user makes inside a team's note from the Team screen: its generation or game, a member added, removed or swapped, or a member's ability, item or moves. Creating, renaming and deleting a team aren't Team edits: they act on the note as a file. An edit is pending until Obsidian has indexed the note and the screen has re-read it (2 seconds at most), and until then the cards may show members in slots they have left. So after a removal, or its Undo, every edit to a member waits: a tap is ignored, with no Notice. After any other edit only a repeat of it does, so moves can be picked quickly one after another. Adding a Pokémon never waits, since a team can hold two of one; suggestions apply one at a time. An Undo is never ignored. `TeamEdits` (`src/view/TeamEdits.ts`, tested), over `TeamSource.edit`. The Pokémon menu's add targets no slot, so it goes straight to `TeamSource.edit`.

## Warnings row

The chips above an open Team's member cards that name what's wrong with it, in a fixed order: the note's own problems (a skipped entry, a generation that isn't one), how many members are counted, then for moves, abilities and held items in turn the **unknown** ones (Team member), each with its "Did you mean" fix when one is close, before the ones a member can't have; what couldn't load comes last, then one Retry. Retry's count is what it asks for again, not the number of lines: each member not loaded (named on its card, not in the row), each move whose details failed once however many members have it, and each evolution line that failed. Built by `warningsRow` (`src/utils/teamWarningsRow.ts`); a chip's hover title shares its phrases but is shaped per chip.

## Pre-evolution move

A move a Team member can know because an earlier stage of its evolution line learns it in the team's game, though the member itself doesn't: Staryu learns Bubble Beam in FireRed/LeafGreen and Starmie doesn't, but a Starmie that evolved from a Staryu knowing it keeps it. Such a move is legal on the member, never flagged, and the move picker offers it in its own section per stage ("As Staryu"), each move once, under the nearest stage that learns it. The stages are the member's pre-evolutions in its line (`preEvolutions`, `src/utils/evolutionStrip.ts`); a move is judged only once the member's and every pre-evolution's learnset have loaded, so nothing is flagged that one of them teaches.

## Team analysis

What a Team's members say about its type matchups, judged on the team's own generation: its typing and its type chart, never the Active Gen's. On defence: each member's multiplier against each attacking type, with counts of members weak to it, resisting it and immune to it. A **shared weakness** is a type that two or more members are weak to, with the weak members outnumbering those that resist it or are immune to it; the headline names the worst three, a member weak at 4× counting twice. An **unresisted** type is one that no member resists or is immune to. A member's ability counts on defence where it changes a matchup (Levitate's Ground immunity, Thick Fat halving Fire and Ice), as it worked in the team's generation; with none written, a species with one ability at that generation is judged with it (Gengar: Levitate through Gen 6, Cursed Body from Gen 7), and one with a choice with none; with an unknown one written (Team member), with none, never the species' only one. On offence: **coverage**, how hard each member hits each single type, with its damaging moves' types as they were in the team's game, or, for a member with no moves, its own types (**STAB coverage**). A move whose damage ignores the type chart (Seismic Toss, Super Fang, Counter, the one-hit KO moves: `src/data/fixedDamageMoves.ts`) is never super-effective and never resisted, only stopped by an immunity. It reports **no super-effective hit** when none hits it super-effectively, and **walled** when every one is resisted or does nothing; a team whose every move is a status move has no coverage, and the headline says no member has a damaging move. Each coverage row names the **strongest** attack at the best multiplier: power in the team's game × accuracy × average hits (`src/data/multiHitMoves.ts`), × 1.5 for STAB. At 60 or less it is a **weak hit**, and a type only one member hits super-effectively has no **backup**. Every place on the team counts, a duplicate once per place, except a member from a later generation than the team's or one the plugin can't show (Team member): those are left out and named as uncounted, and so is a move that hasn't loaded or is unknown. Held items, abilities that change offence (Pixilate, Scrappy) and moves whose type varies (Hidden Power, counted as Normal) are not modelled.

The rest is `src/utils/teamInsights.ts`, shown with the two tables in tabs (`src/utils/teamTabs.ts`): Defence, Offence, Balance and Suggestions under the member cards, or on a phone Team (cards, headlines and suggestions), Defence, Offence and Balance. A **safe switch-in** is a teammate that takes a member's weakness at under 1×. The **attack split** counts physical and special moves, by type through Gen 3 (Move category), and names a move on a member's clearly lower attacking stat (never in Gen 1, whose one Special stat isn't kept). **Hard to hit** lists the fully evolved loaded Pokémon of the generation that no member hits super-effectively, naming apart those no type does. **Base bulk** is √(HP × Defense) and √(HP × Special Defense). A **suggestion** is a fully evolved Pokémon that joins a team with room, or takes a member's place, and closes clearly more gaps (a shared weakness counts 2, an unresisted type 1, a type with no super-effective hit 1) than it opens, less 2.5 for each Team role only the old member played. It is judged by its own types, never has a base stat total under 90% of the one it replaces, and is legendary or mythical only for a team that already has one; whether the team's game has it isn't checked. Swapping one in leaves the old member's ability, item and moves behind, with an Undo. Its "From" chips narrow suggestions to the generations Pokémon first appeared in (a Regional form's is its own; none picked is all), up to the team's own; the pick is view state, kept from one team to the next and never saved (`suggestionPool`).

## Team role

What a move does for a Team beyond damage: entry hazards, hazard removal, recovery, status, stat boosts, pivoting or priority. Hand-kept by move and dated by generation in `src/data/moveRoles.ts` (Defog removes the team's own hazards only from Gen 6, Teleport pivots from Gen 8); a move that does it only by chance or in some weather has no role. Each role's name in the Roles panel is an Info popover target that says what the role is for.
