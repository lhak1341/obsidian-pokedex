# Pokedex

**Every Pokemon, Gen 1–9, inside Obsidian.** Browse, filter, and inspect the full National Dex (1137 entries, regional and alternate forms included) from a pane in your vault, powered by [PokeAPI](https://pokeapi.co/).

![Card view in light and dark themes, split by a diagonal: sprite tiles tinted by type, with stat sparkbars underneath](docs/images/card-view.png)

## Find the one you want

Filter by Type, Generation, Ability, Stats, Rarity, EV yield, and Traits or Quirks; combine as many as you like. Here, Fire and Flying leaves six Pokemon out of 1137. Quick search takes a name or a number, forgives a typo ("gyrados" finds Gyarados) and works from the keyboard. The DNA button in the search box adds each match's whole evolution line.

![Type filter open with Fire and Flying selected, narrowing the grid to six Pokemon](docs/images/type-filter.png)

## Table or cards

Switch between a sortable **table** and a **card grid** from the toolbar. Each keeps its own choice of Fields to show. Cards come in three sizes and show the value the list is sorted by.

The screenshot below is set to Gen 3 with the Held Item quirk on, so every row has an item, and the Held item and Capture columns are switched on. Both are off by default. Held items come from Gen 3 to 7 and Capture locations from Gen 3 to 8; the default Active gen, Gen 9, has neither in PokeAPI, so those two columns read "-" there.

![Table view at Gen 3, filtered to Pokemon that hold an item, with Held item and Capture columns](docs/images/table-view.png)

## Everything on one screen

The detail screen puts the evolution chain, base stats, abilities, capture and breeding data, flavor text, and a move browser side by side. Hover any move, ability, or item for its description.

![Teddiursa's detail screen: evolution chain, base stats, abilities, capture and breeding, and level-up moves](docs/images/detail-screen.png)

## Build a team

A team holds up to six Pokemon, each with an ability, a held item and up to four moves if you choose them, and belongs to one generation. The Team screen flags moves, abilities and items a Pokemon can't have there, then shows the team's shared weaknesses, type coverage and roles, and suggests changes.

Each team is a Markdown note in your vault, so you can also read and edit it by hand. Start one from the **Teams** button above the list, with the "Pokedex: Open teams" command, or by right-clicking a Pokemon.

![Team screen: six Gen 3 Pokemon with their abilities, items and moves, a warning that Skarmory can't learn Roost, and the Defence tab below](docs/images/team-screen.png)

## On your phone

Obsidian mobile gets the same Pokedex, laid out for a narrow screen: Card view as the list, and a detail screen split into About, Evolution, Stats and Moves tabs. The screenshots are Obsidian's mobile emulation at 390 × 844, not a real device.

![Phone layout: Card view of the first twelve Pokemon, and Teddiursa's detail screen with About, Evolution, Stats and Moves tabs](docs/images/phone-view.png)

## Features

- **Sortable, filterable table**, with columns you choose.
- **Card view**, remembered per pane width. Tap a tile for a panel with every Field.
- **Favourites.** Star a Pokemon on its detail screen; favourites are marked in both lists and toggled by right-click or press and hold.
- **Any generation's data.** The Active gen setting shows typing, stats, abilities, moves and the rest as they were in that generation. Move lists start at Gen 3.
- **Mobile and narrow panes.** Runs on Obsidian mobile; a narrow pane gets a compact toolbar, a sideways-scrolling table with No. and Name pinned, and a detail screen laid out for its width.
- **Move browser** with a move list for each game of the Active gen (for Gen 9: S/V, Legends: Z-A and Champions).
- **Mega Evolution and Gigantamax.** Switch to a Pokemon's Mega or Gigantamax form on its detail screen, including Mega X/Y pairs and the Legends: Z-A Megas.
- **Regional and alternate forms.** Alolan, Galarian, Hisuian, and Paldean forms appear alongside their base species, and so do forms that play differently, such as Wash Rotom, Attack Deoxys, and Midnight Lycanroc.
- **Data works offline.** All Pokemon data ships with the plugin and updates with it. Only images are downloaded, and they are saved on your device as you view Pokemon.
- **Shiny toggle** on sprites and artwork.
- **View history** with prev/next navigation between viewed Pokemon.
- **Reduce motion** setting, also following the OS preference.

## Disclosures

- **Network use**: this plugin downloads only images: sprites, artwork, and item images from `raw.githubusercontent.com`, where PokeAPI hosts them, as you view Pokemon. All Pokemon data ships inside the plugin, so `pokeapi.co` is no longer contacted. No other network requests are made.
- **Caching**: images are saved in a per-device IndexedDB database as you view them, so each is downloaded once. They are never written to your vault and do not sync between devices. **Clear images** in settings removes them all. Pokemon data saved by older versions is deleted when the plugin starts, and saved images are kept. Versions before 0.2.0 cached to a `cache` folder inside the plugin's folder; it is deleted once on first start after updating.
- **Your vault**: the plugin writes only Team notes, when you create or edit a team: one Markdown note per team, in the folder set in settings (`Pokédex teams` by default). Renaming or deleting a team renames or deletes its note.
- **No telemetry**: this plugin does not collect or transmit any usage analytics.
- **No account or payment required.**
- **No ads.**
- Source is fully open (this repository).

## Usage

Open the Pokedex view via the ribbon icon or the "Pokedex: Open" command. In the plugin's settings tab, choose which generations to browse, the Active gen, the sprite style, the fonts and the team folder. It also shows the date of the Pokemon data and how much space saved images take, with a button to clear them.

## Installation

Not on the community plugin store. Either:

- **Manual:** download `main.js`, `styles.css`, and `manifest.json` from a [release](https://github.com/lhak1341/obsidian-pokedex/releases) into `<vault>/.obsidian/plugins/lhak-pokedex/`, then enable it in Obsidian's Community Plugins settings.
- **BRAT:** add this repo to [Obsidian42 - BRAT](https://github.com/TfTHacker/obsidian42-brat) as a beta plugin.

## Development

```bash
bun install
bun run check     # typecheck + lint + tests: the gate CI and releases run
bun run test      # vitest
bun run typecheck # svelte-check
bun run build     # production bundle (esbuild only; it does not typecheck)
bun run deploy    # typecheck + build + copy into the configured test/live vaults
```

See [CLAUDE.md](./CLAUDE.md) for architecture notes and gotchas if you're working on this plugin.

## License

MIT, © 2026 lhak1341. See [LICENSE](./LICENSE).
