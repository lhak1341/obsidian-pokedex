# PokeAPI's move history checked against Showdown (for ticket 06)

Run 2026-12-11. PokeAPI side: `move_changelog.csv`, `moves.csv`, `types.csv` and `version_groups.csv` (PokeAPI/pokeapi, `data/v2/csv`), the tables `past_values` is built from. Showdown side: `data/moves.ts` plus the `gen3` to `gen8` and `gen7letsgo` mods (smogon/pokemon-showdown), each layered on the next later generation.

Method: for each move and game, take per field the first non-empty value among changelog rows whose version group comes after that game (by `version_groups.order`), else the current value; compare type, power, accuracy and PP with Showdown's. A Showdown power of 0 or 1 and an accuracy of `true` were read as "none".

Games compared: Emerald, HeartGold/SoulSilver, Black 2/White 2, OR/AS, USUM, Let's Go, Sword/Shield, Scarlet/Violet. Not compared: D/P, Platinum, B/W, X/Y, S/M, FRLG (the earlier games of a generation), the Legends games and Champions.

Result: 5,103 move-and-game pairs, 27 differing values.

| Games | PokeAPI differs from Showdown (PokeAPI / Showdown) |
|---|---|
| Emerald to Sword/Shield | Luster Purge power 95 / 70 |
| USUM, Let's Go, Sword/Shield | Shore Up PP 5 / 10 |
| Sword/Shield | Grassy Glide power 55 / 70, Wicked Blow 75 / 80, Glacial Lance 120 / 130 |
| Sword/Shield, Scarlet/Violet | Take Heart PP 10 / 15 |
| Emerald | accuracy: Bide, Struggle, Foresight, Lock-On, Odor Sleuth none / 100; Nature Power none / 95; Nightmare, Memento 100 / none |
| HeartGold/SoulSilver | Punishment power 60 / none (variable power, not an error) |
| Scarlet/Violet | Burning Bulwark, Tachyon Cutter, Dragon Cheer accuracy 0 / none (PokeAPI writes 0 for "none") |

Also read from the changelog:

- No row is dated to Legends: Arceus, Legends: Z-A, Champions, BDSP or the Scarlet/Violet DLC.
- Let's Go changes are dated in and out (Absorb: 20 before Let's Go, 40 before Sword/Shield, 20 now).
- Type changes: Karate Chop, Gust, Sand Attack and Bite at Gold/Silver; Curse (`unknown`) at Black/White; Sweet Kiss, Charm and Moonlight at X/Y.
- Me First's power is written as 0 before Black/White.
- An empty field means "unchanged", so PokeAPI cannot say that a value used to be "none"; Nightmare's and Memento's Gen 3 accuracy are of that kind.
