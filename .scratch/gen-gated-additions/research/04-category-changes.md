# Move category changes after the Gen 4 physical/special split (research for ticket 04)

Researched 2026-12-11. Primary source: Pokémon Showdown's per-generation mod files (https://github.com/smogon/pokemon-showdown/tree/master/data/mods), where a mod states only what differs from the next generation, so a `category:` key in a gen mod's move entry is the simulator's record of a category change. Game-data cross-checks come from Serebii's AttackDex. Bulbapedia refuses WebFetch (HTTP 403), so its claims arrive only as search snippets and are marked that way. Files were read through WebFetch's summariser, which was asked to quote every line containing "category". The gen6 file is the positive control: the summariser found Water Shuriken's override there, so that detector fires.

## Answer

Mainline games (the games the plugin's Active Gen covers): **Water Shuriken is the only post-Gen 4 category change.** It is Physical in X/Y and Omega Ruby/Alpha Sapphire, and Special from Sun/Moon onward. No mainline generation has a move whose category differs between its games.

The spin-off "Legends" games (not mainline version groups in the Active Gen sense) change four moves, three of them across the Status/damaging line:

| Move | Game (PokeAPI version group) | Mainline category | Category in that game | Crosses Status/damaging? |
|---|---|---|---|---|
| Water Shuriken | X/Y, OR/AS (`x-y`, `omega-ruby-alpha-sapphire`) | Special (Gen 7+) | Physical | no |
| Spikes | Legends: Arceus (`legends-arceus`) | Status | Physical, 40 power | yes |
| Stealth Rock | Legends: Arceus | Status | Physical, 40 power | yes |
| Double Hit | Legends: Arceus | Physical | Status | yes |
| Dark Void | Legends: Z-A | Status | Special, 60 power | yes |

Outside this ticket's range: Bite went Physical to Special in Gen 2 when it became Dark, which is the type-derived rule, not a per-move change (Bulbapedia snippet, below).

## Evidence

### Showdown gen mods (mainline)

- `data/mods/gen6/moves.ts`: one move entry carries `category:`, key `watershuriken`, line `category: "Physical",`. The only other "category" in the file is a comparison in `wideguard` (`move.category === 'Status'`).
- `data/mods/gen7/moves.ts`, `gen8/moves.ts`, `gen7letsgo/moves.ts`, `gen8bdsp/moves.ts`, `gen8dlc1/moves.ts`, `gen9dlc1/moves.ts`, `gen9predlc/moves.ts`, `gen6xy/moves.ts`: zero occurrences of the substring "category" (case-insensitive). Each file was reported complete, from `export const Moves` to the closing `};`. So the simulator records no category difference for Gen 7 vs 8, Let's Go, BDSP, Sword/Shield before its DLC, Scarlet/Violet before its DLC, or X/Y vs OR/AS.
- `data/mods/gen5/moves.ts`: the only `category:` is `category: "Special",` inside `futuresight`'s `onTry` `moveData` object, which builds the delayed hit and is not a top-level override. Future Sight is Special in current data anyway.
- `data/mods/gen4/moves.ts`: no top-level `category:`. Nested `moveData` objects in `doomdesire` and `futuresight` (`category: "Special",`) and in `bide`'s condition (`category: "Physical",`) build the delayed or stored hit. `beatup` assigns `move.category = 'Physical';` in `onModifyMove`; that is the Gen 4 Beat Up mechanic (Physical, typeless), and Beat Up is Physical in current data too. None of these is a change against later generations.
- Limitation: Showdown models only the games it simulates. It has no mod for either Legends game, so its silence proves nothing about them.

### Serebii (Water Shuriken)

- https://www.serebii.net/attackdex-xy/watershuriken.shtml (Gen 6, level-up table headed "XY" and "ΩRαS"): the Category cell is the image `/pokedex-bw/type/physical.png`.
- https://www.serebii.net/attackdex-sm/watershuriken.shtml ("This Pokédex entry is for Generation VII Pokémon games."): the Category cell is `/pokedex-bw/type/special.png`.

### Bulbapedia (search snippets only)

- Damage category page, https://bulbapedia.bulbagarden.net/wiki/Damage_category: Bite and Water Shuriken are "the only moves to have changed categories outside of Generation IV and Pokémon Legends: Arceus"; "Water Shuriken was changed from physical to special in Generation VII"; Bite "was changed from physical to special in Generation II" when it became Dark. One summary noted the page predates Legends: Z-A.
- List of modified moves, https://bulbapedia.bulbagarden.net/wiki/List_of_modified_moves: the snippet showed only a "Move category changes" table row naming Double Hit, Spikes and Stealth Rock.
- Dark Void (move): "In Pokémon Legends: Z-A, Dark Void is a special move", restoring 50% of damage dealt as HP.
- Spikes (move) and Stealth Rock (move): in Legends: Arceus each is a physical move that deals direct damage with base power 40 and leaves splinters for 3 turns (4 in Strong Style, 2 in Agile Style).
- Double Hit (move): in Legends: Arceus it is a status move that makes the user Primed (its attacks deal 50% more damage).

### Legends: Arceus (Dittobase)

- https://www.dittobase.com/legends-arceus/moves/spikes: Category "Physical", Power 40, Accuracy 100, PP 20, "The spikes left behind by this attack continue to damage the target for several turns."
- https://www.dittobase.com/legends-arceus/moves/stealth-rock: Category "Physical", Power 40, Accuracy 100, PP 20, "The user launches countless stones at the target."
- https://www.dittobase.com/legends-arceus/moves/double-hit: Category Status, no power or accuracy, PP 10, "The user adopts a hard-hitting stance to increase the damage dealt by its moves by 50 percent."
- Serebii has no Legends: Arceus AttackDex: `/attackdex-la/…` returned 404, and its Scarlet/Violet pages for these three moves carry no Legends: Arceus section.

### Legends: Z-A (Serebii)

- https://www.serebii.net/legendsz-a/attacks.shtml (columns Name, Type, Cat, Cooldown, Base Power): Dark Void, type `dark.gif`, category `/pokedex-bw/type/special.png`, cooldown 12, power 60. The summariser was asked for every "other" (status) move with power above 0 and every Physical/Special move with no power. It found none of the first. The second gave only Heavy Slam, Heat Crash and Super Fang (Physical, power "--"), which compute their damage and are Physical in the mainline games too.
- https://www.serebii.net/attackdex-sv/darkvoid.shtml: Scarlet/Violet category `other.png`, power 0; its Z-A section gives power 60 and a 12-second cooldown.
- Game8 and Dittobase list Dark Void as Status in Z-A, which contradicts Serebii and Bulbapedia. Their lists may carry over mainline data; Serebii's Z-A table and the 60 power support Special.
- Not checked: a full comparison of Z-A's Physical-vs-Special labels against the mainline games. The Serebii check above covers Status/damaging crossings only. A Physical/Special swap in Z-A would not show up in it.
- Secondary: PokéBase Q&A https://pokemondb.net/pokebase/436278/which-moves-had-their-damage-category-changed-in-gen-or-later (Dec 2025 to Jan 2026) gives the same set: Water Shuriken, Gen 6 to 7; Double Hit, Spikes and Stealth Rock in Legends: Arceus; Dark Void, Status to Special in Z-A. Its answer gives the Legends: Arceus directions inconsistently, and a commenter notes they apply to Legends: Arceus only, not BDSP. The directions in the table above come from Dittobase and Bulbapedia.

### PokeAPI has no category history

`move_changelog.csv` (https://github.com/PokeAPI/pokeapi/blob/master/data/v2/csv/move_changelog.csv) has the header `move_id,changed_in_version_group_id,type_id,power,pp,accuracy,priority,target_id,effect_id,effect_chance`, with no damage class column, and no row for move 594 (Water Shuriken). Together with research 01 §1 (Water Shuriken's `past_values` is `[]`), this means the exception list has to be kept by hand.

## Implication for the exception list

For mainline version groups the hand list needs one row: Water Shuriken is `physical` for `x-y` and `omega-ruby-alpha-sapphire`, and PokeAPI's current `special` applies from `sun-moon` on. If the plugin ever shows the Legends games' move data, add Spikes, Stealth Rock (Physical) and Double Hit (Status) for `legends-arceus`, and Dark Void (Special) for Legends: Z-A. Those are per-game rows, not per-generation: BDSP, Gen 8 like Legends: Arceus, keeps the mainline categories (`gen8bdsp` mod has no category override).
