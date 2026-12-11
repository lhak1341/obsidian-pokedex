# Gen-by-gen catalog: Pokédex-shaped additions and era-changed data (research for ticket 01)

Researched 2026-12-11 against live PokeAPI (https://pokeapi.co/api/v2/), PokeAPI's own source CSVs (https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv, the tables the past_* fields are built from), and Bulbapedia (WebFetch is refused by Bulbapedia with HTTP 403, so Bulbapedia claims below come through web-search snippets and are marked as such). PokeAPI excerpts were read through WebFetch, which returns quotes of at most 125 characters; long values are quoted in consecutive pieces. Row counts from the CSVs were tallied by WebFetch's summariser and are approximate where marked "~"; every row list quoted in full below was returned in full.

`docs/multi-gen-expansion-plan.md` settles none of the past_* data: it has no mention of `past_types`, `past_abilities`, `past_stats`, `past_values`, damage class, hidden abilities or the Fairy type. What it does settle: Z-Moves, Dynamax and Terastallization are out of scope as battle mechanics (lines 80, 87, 95), and its stats section (and `STAT_OVERRIDES`) rests on the premise that "`/pokemon/{id}.stats` only returns the current (latest-game) base stat line" with "no per-version-group stats field". That premise is now false (see item 6).

## Summary table

| Item | Gen | PokeAPI field | Shape | Plugin today |
|---|---|---|---|---|
| Move category (physical/special/status) | 4 (split); type-derived in 1-3 | `move.damage_class` (current only) | Pokédex | Not shown; `RawMove`/`MoveDetail` lack it (types.ts:301-322) |
| Category changes after Gen 4 (Water Shuriken physical to special, Gen 7) | 7 | not served: `past_values` has no damage-class key; Water Shuriken's `past_values` is `[]` | Pokédex | n/a |
| Move power/accuracy/PP/type/effect chance by era | 2-9 (204 changelog rows) | `move.past_values[]` {accuracy, power, pp, effect_chance, effect_entries, type, version_group} | Pokédex | Shows current values at every Active Gen (MoveBrowser.svelte:143-151, normalize.ts:139) |
| Move priority/target changes | various | not served (in `move_changelog.csv`, not in `past_values`) | battle-leaning | n/a |
| Pokémon typing by era (Fairy retypes, Magnemite line, Rotom forms) | 2, 5, 6 | `pokemon.past_types[]` {generation, types} | Pokédex | Current typing at every Active Gen (normalize.ts:1135, DetailScreen.svelte:410, filterPokemon.ts:138) |
| Abilities by era (slot added, ability replaced) | 4, 6, 7, 8, 9 | `pokemon.past_abilities[]` {generation, abilities[{ability or null, is_hidden, slot}]} | Pokédex | Current abilities at every Active Gen (normalize.ts:1138, 1175-1176; filterPokemon.ts:178) |
| Hidden abilities | 5 | `abilities[].is_hidden`; absence before Gen 5 is `past_abilities` {generation-iv, slot 3, ability null} | Pokédex | Shown always, labelled "Hidden Ability (G5+)", no Active Gen input (AbilitiesPanel.svelte:28-33) |
| Base stats by era | 1 (Special), 6, 7, 8, 9 | `pokemon.past_stats[]` {generation, stats[{base_stat, effort, stat}]} | Pokédex | Hand table `STAT_OVERRIDES` (constants.ts:435-472) covers 30 of the ~57 changed pokemon; misses Gen 7's wave and Gen 9's changes |
| EV yield by era | 4, 7, 8, ... | same `past_stats[].stats[].effort` | Pokédex | Current EV yield at every Active Gen (normalize.ts:1137, DetailScreen.svelte:431, filterPokemon.ts:188) |
| Gen 1 Special stat | 1 | `past_stats` {generation-i, stat "special" (id 9)}, 151 rows | Pokédex | Not shown; Active Gen 1 shows six stats (settings.ts:83 offers Gen 1-2) |
| Dark and Steel types | 2 | `type.generation` (steel: generation-ii) | Pokédex | Always listed (constants.ts:193-197, FilterBar.svelte:136) |
| Fairy type | 6 | `type.generation` (fairy: generation-vi) | Pokédex | Always listed (same lines) |
| Type chart changes | 2 (Gen 1 chart), 6 (Ghost/Dark vs Steel) | `type.past_damage_relations[]` {generation, damage_relations} | Pokédex if a chart is added | No type chart or weakness display exists (two-tool grep: 0 hits for damage_relations/weakness/effectiveness in src) |
| Base friendship (70 to 50 in Gen 8) | 8 | `species.base_happiness` current only; not served by era | Pokédex | Not read (not in `RawSpecies`, types.ts:73-96) |
| Catch rate changes | 1 (Yellow), 7 (USUM Ultra Beasts), LGPE | `species.capture_rate` current only; not served by era | Pokédex | Current value at every Active Gen (normalize.ts:1151, DetailScreen.svelte:505) |
| Egg groups | 2 | `species.egg_groups` current only; no past field | Pokédex | Current value (normalize.ts:1181, DetailScreen.svelte:509) |
| Move/ability effect text by era | 3+ | `move.effect_changes[]`, `ability.effect_changes[]`, `past_values[].effect_entries` | Pokédex | Not shown (move tooltip is flavor text per version group, normalize.ts:132-139) |
| TM/HM numbers per game | 1+ | `move.machines[]` {machine, version_group} | Pokédex | Not shown |
| Regional dex numbers | 1+ | `species.pokedex_numbers[]` | Pokédex | Not shown |
| Z-Moves | 7 | 36 `/move` entries ending `--physical` or `--special`, `learned_by_pokemon` empty | battle-only | Out of scope (plan:80, 95) |
| Max/G-Max moves | 8 | 19 `max-*` moves; no `g-max-*` move resources (`/move/g-max-wildfire` 404) | battle-only | Out of scope |
| Tera type (Ogerpon, Terapagos) | 9 | not served: no tera key on `/pokemon`; only `/type/stellar` (id 19) exists | battle-only | Out of scope (plan:87) |

## How the past_* fields are dated (applies to every item below)

`past_types`, `past_abilities` and `past_stats` carry a `generation`: the LAST generation in which the listed values held. Clefairy: `"past_types":[{"generation":{"name":"generation-v",...},"types":[{"slot":1,"type":{"name":"normal",...}}]}]` with current `"types":[{"slot":1,"type":{"name":"fairy",...}}]` (Normal through Gen 5, Fairy from Gen 6). So for Active Gen g, take the entry with the smallest generation >= g; none means current data.

`past_stats` and `past_abilities` list only what changed (per stat, per slot), so entries layer: Arbok's `past_stats` is a generation-i entry (`{"base_stat":65,"effort":0,"stat":{"name":"special",...}}`) and a generation-vi entry (`{"base_stat":85,"effort":2,"stat":{"name":"attack",...}}`); at Active Gen 3 only the generation-vi one applies. An ability entry of `null` means that slot did not exist then.

`move.past_values[].version_group` is the version group in which a change took effect, and the entry holds the values from BEFORE it (the source CSV column is named `changed_in_version_group_id`). Bite: `"past_values":[{"accuracy":null,"power":null,"pp":null,"effect_chance":10,"effect_entries":[],` ... type normal, version_group gold-silver; Bite was Normal in Gen 1 and Dark from Gold/Silver. A `null` field means "unchanged at that step", so a shown game takes, per field, the first non-null value among entries whose version group comes after it, else the current value. Tackle: `[{"accuracy":95,"power":35,"pp":null,"effect_chance":null,"effect_entries":[],"type":null,"version_group":` black-white, then a sun-moon entry with power 50: Tackle is 35/95 in Gen 1-4, 50/100 in Gen 5-6, 40/100 from Gen 7. The plugin shows 40/100 in its FRLG tab.

## 1. Move category (damage class), Gen 4

Before Gen 4 a damaging move's category came from its type; from Diamond/Pearl each move has its own (Bulbapedia, Move category, via search snippet: https://bulbapedia.bulbagarden.net/wiki/Damage_category). PokeAPI serves only the current class: `/move/tackle` `"damage_class":{"name":"physical","url":"https://pokeapi.co/api/v2/move-damage-class/2/"}`; `/move/charm` `"damage_class":{"name":"status",...}`.

Did any move's class change after Gen 4? Yes, at least Water Shuriken, physical in Gen 6 and special from Gen 7 (Bulbapedia via search snippet). PokeAPI does not record it: `/move/water-shuriken` has `"damage_class":{"name":"special",...}`, `"generation":{"name":"generation-vi",...}` and `"past_values":[]`. The keys of a `past_values` element are exactly accuracy, power, pp, effect_chance, effect_entries, type, version_group (read off `/move/curse`), and `move_changelog.csv`'s header is `move_id,changed_in_version_group_id,type_id,power,pp,accuracy,priority,target_id,effect_id,effect_chance`: there is no damage-class column anywhere in the history. A Gen 4-6 view of Water Shuriken would show Special unless the plugin hand-curates it. Whether Water Shuriken is the only post-Gen 4 change was not confirmed (Bulbapedia's page could not be fetched).

For Gen 1-3 a type-derived category is computable, but from the era's type, not the current one: Bite was Dark (special) in Gen 2-3 per Bulbapedia's snippet ("switched twice"), Gust and Karate Chop were Normal in Gen 1 (`/move/gust` past_values: type normal, version_group gold-silver), and Curse was the `unknown` type (`/type/10001`) until Black/White (`/move/curse` past_values: `"type":{"name":"unknown",` ... `"version_group":{"name":"black-white",`). The map's decision (category hidden for shownGen 1-3) avoids all of this.

Plugin: not shown. `RawMove` (src/data/types.ts:301-311) and `MoveDetail` (types.ts:313-322) have no damage_class; `normalizeMoveDetail` (src/data/normalize.ts:132-140) returns type/power/accuracy/pp/description only. Adding it means a new `RawMove` field and an `isStale` check on the `moves/` cache (src/data/CLAUDE.md). Shape: Pokédex.

## 2. Move past values (power, accuracy, PP, type, effect chance), Gen 2-9

Served: `move.past_values`. `move_changelog.csv` has 204 rows by version group of change: gold-silver (id 3) 20, ruby-sapphire (5) 2, diamond-pearl (8) 20, platinum (9) 1, black-white (11) 39, x-y (15) 83, sun-moon (17) 11, lets-go-pikachu-lets-go-eevee (19) 5, sword-shield (20) 16, scarlet-violet (25) 7 (ids checked live: `/version-group/3` gold-silver, 15 x-y, 19 lets-go-pikachu-lets-go-eevee generation-vii, 25 scarlet-violet generation-ix). The CSV also tracks priority, target and effect id, which the API's `past_values` drops (effect text comes back as `effect_entries`).

Examples: Charm `[{"accuracy":null,"power":null,"pp":null,"effect_chance":null,"effect_entries":[],"type":{"name":"normal"` ... version_group x-y (Normal before Gen 6, Fairy now); Hidden Power power 1 until x-y; Curse type unknown until black-white.

Plugin: MoveBrowser shows `detail.type`, `detail.power`, `detail.accuracy`, `detail.pp` (src/view/components/MoveBrowser.svelte:143-151), all current values from `normalizeMoveDetail` (normalize.ts:139), whatever game tab is shown. The heading names the shown generation (MoveBrowser.svelte:64, `shownGen` from src/utils/moveRows.ts:98) while the numbers ignore it: Active Gen 3 Charm reads Fairy, Tackle 40/100. Same data path as the Category column (`MoveDetail` plus an `isStale` check), keyed by shown version group rather than by generation, since a change can land mid-generation (platinum, lets-go). Shape: Pokédex.

## 3. Pokémon typing by era (past_types), Gen 2 and Gen 6 (plus Rotom, Gen 5)

Served: `pokemon.past_types`. `pokemon_types_past.csv` has 36 rows over 29 pokemon, listed in full:

- generation_id 1 (pure Electric before Steel joined in Gen 2): 81 Magnemite, 82 Magneton.
- generation_id 4 (Electric/Ghost until Gen 5): 10008-10012, the five Rotom appliance forms. Not rows in this plugin (it browses the default variety only).
- generation_id 5 (pre-Fairy typing, changed in Gen 6), 22 pokemon: 35 Clefairy, 36 Clefable, 39 Jigglypuff, 40 Wigglytuff, 122 Mr. Mime (Psychic), 173 Cleffa, 174 Igglybuff, 175 Togepi, 176 Togetic (Normal/Flying), 183 Marill, 184 Azumarill (Water), 209 Snubbull, 210 Granbull, 280 Ralts, 281 Kirlia, 282 Gardevoir (Psychic), 298 Azurill (Normal), 303 Mawile (Steel), 439 Mime Jr. (Psychic), 468 Togekiss (Normal/Flying), 546 Cottonee, 547 Whimsicott (Grass).

So 24 browsable rows of this plugin change type with Active Gen. Togepi and Snubbull lines were Normal; Clefairy, Jigglypuff, Cleffa and Igglybuff too.

Plugin: `types` comes from current `pokemon.types` (normalize.ts:1135) and `scopeToActiveGen` does not touch it (src/utils/activeGenScope.ts:31-34, 68-80), so the detail badges (src/view/components/DetailScreen.svelte:410), the Type filter (src/utils/filterPokemon.ts:138), the table's Type column and sort all show Fairy at Active Gen 3. Shape: Pokédex. Note `RawPokemon` (types.ts:12-51) has none of the past_* keys, so reading them is a new raw field and needs an `isStale` check on the pokemon cache.

## 4. Abilities by era (past_abilities) and hidden abilities (Gen 5)

Served: `pokemon.past_abilities`. `pokemon_abilities_past.csv` has ~569 rows: generation_id 3 ~89, 4 ~421, 5/6/7/8 together 60 (all 60 listed by WebFetch).

- Hidden abilities: all ~421 generation-iv rows are the same shape, `slot 3, is_hidden 1, ability empty`, i.e. "no hidden ability through Gen 4". Butterfree and Clefairy carry one. That is how PokeAPI encodes "hidden abilities arrived in Gen 5"; a species whose hidden ability was added later has a later row instead (e.g. 145 Zapdos, `145,5,31,1,3`: hidden ability slot held ability 31 through Gen 5; 243-245 the legendary beasts through Gen 6).
- Second ability slot added later: the ~89 generation-iii rows, e.g. Clefairy `"abilities":[{"is_hidden":false,"slot":2,"ability":null}]` for generation-iii (Magic Guard arrived in Gen 4).
- Replaced abilities: Gengar `"past_abilities":[{"generation":{"name":"generation-vi",...},"abilities":[{"is_hidden":false,"slot":1,"ability":{"name":"levitate",...}}]}]` against current `"abilities":[{"is_hidden":false,"slot":1,"ability":{"name":"cursed-body",...}}]` (Levitate through Gen 6). Gen 8 rows (Legends: Arceus / SV changes) include 393-395 Piplup line, 900 Kleavor, 902, 905 and several Hisuian forms (10229-10248).

How a Gen 3-4 view should treat hidden abilities is a design call, but the data decides it can be hidden exactly: for Active Gen <= 4 the generation-iv entry nulls slot 3 for nearly every species.

Plugin: `AbilitiesPanel` takes no Active Gen (src/view/components/AbilitiesPanel.svelte:5-8) and always draws hidden abilities under the static label "Hidden Ability (G5+)" (AbilitiesPanel.svelte:28-33). `abilities`/`abilityNames` are current (normalize.ts:1138, 1175-1176) and unscoped, and the Ability filter (filterPokemon.ts:178) and the Compound Eyes/Pickup quirks (src/utils/quirksAndTraits.ts:36-37) read `abilityNames`, hidden abilities included: at Active Gen 3 Gengar shows Cursed Body. Shape: Pokédex.

## 5. Types themselves and the type chart: Dark/Steel (Gen 2), Fairy (Gen 6)

Served: `type.generation` dates each type: `/type/steel` `"generation":{"name":"generation-ii",...}`, `/type/fairy` `"generation":{"name":"generation-vi",...}` (88 pokemon, `"past_damage_relations":[]`). `/type?limit=50` also lists `stellar` (19), `unknown` (10001) and `shadow` (10002).

Chart changes: `type.past_damage_relations`, from `type_efficacy_past.csv` (6 rows, all listed): Gen 1 only, Poison to Bug 2x, Bug to Poison 2x, Ghost to Psychic 0x, Ice to Fire 1x; through Gen 5, Ghost to Steel 0.5x and Dark to Steel 0.5x (Steel lost those resistances in Gen 6). `/type/ghost` has two entries (generation-i, generation-v); `/type/steel` `"past_damage_relations":[{"generation":{"name":"generation-v",...},`.

Plugin: `TYPE_NAMES` lists all 18 with no generation (src/data/constants.ts:193-197); the Type filter renders every one (src/view/components/FilterBar.svelte:136), and quick-jump/typo matching read the same list (src/utils/quickJump.ts:30, src/utils/typoMatch.ts:39). There is no type chart or weakness view at all (0 hits for damage_relations, weakness, effectiveness, damage_class across src with both git grep and the Grep tool; Grep found `is_hidden` in 4 files as a positive control), so the chart changes matter only if a chart is added. Shape: Pokédex.

## 6. Base stats and EV yield by era (past_stats): STAT_OVERRIDES is incomplete

Served now: `/pokemon` has `past_stats` (top-level keys of `/pokemon/ogerpon`, in order: id, name, base_experience, height, is_default, order, weight, abilities, past_abilities, forms, game_indices, held_items, location_area_encounters, moves, species, sprites, cries, stats, past_stats, types, past_types). The plan doc's premise that no per-era stats field exists is out of date. Each entry carries `effort` too, so EV-yield changes are served in the same field.

`pokemon_stats_past.csv` has 235 rows: generation_id 1 151 rows (the Gen 1 Special stat, e.g. Clefairy `{"base_stat":60,"effort":0,"stat":{"name":"special",...}}`), 3 6, 5 30, 6 35, 7 5, 8 8. The 84 non-Gen-1 rows, compared with `STAT_OVERRIDES` (constants.ts:435-472):

- generation_id 5 (Gen 6 buff wave), 29 pokemon: 12, 15, 18, 25, 26, 31, 34, 36, 40, 45, 62, 65, 71, 76, 181, 182, 184, 189, 267, 295, 398, 407, 508, 521, 526, 537, 542, 545, 553. Exactly `STAT_OVERRIDES`' 29 Gen 6 keys with the same base values (Butterfree `{"base_stat":80,"effort":2,"stat":{"name":"special-attack"`; constants.ts:436 has 80).
- generation_id 6 (Gen 7 buff wave), 25 species plus Mega Alakazam (10037): 24 Arbok, 51 Dugtrio, 83 Farfetch'd, 85 Dodrio, 101 Electrode, 103 Exeggutor, 164 Noctowl, 168 Ariados, 211 Qwilfish, 219 Magcargo, 222 Corsola, 226 Mantine, 277 Swellow, 279 Pelipper, 284 Masquerain, 301 Delcatty, 313 Volbeat, 314 Illumise, 337 Lunatone, 338 Solrock, 358 Chimecho, 527 Woobat, 558 Crustle, 614 Beartic, 615 Cryogonal. None is in `STAT_OVERRIDES`. Live check: Arbok current `{"base_stat":95,"effort":2,"stat":{"name":"attack",...}}`, past generation-vi `{"base_stat":85,"effort":2,"stat":{"name":"attack",...}}`; the plugin shows 95 at Active Gen 3-6.
- generation_id 7: 681 Aegislash and 10026 Aegislash Blade (Def/SpDef 150; `STAT_OVERRIDES` has 681, constants.ts:472), and 199 Slowking, an EV-only change (past generation-vii `{"base_stat":110,"effort":3,"stat":{"name":"special-defense",...}}`, current base 110 effort 2).
- generation_id 8 (changed in Gen 9): 488 Cresselia (past Def 120 / SpDef 130, current 110 / 120), 888 Zacian and 889 Zamazenta (past Attack 130, current 120), 10188/10189 their Crowned forms. Live: Zacian `"past_stats":[{"generation":{"name":"generation-viii",...},"stats":[{"base_stat":130,"effort":0,"stat":{"name":"attack",...}}]}]`. `STAT_OVERRIDES`' own comment says Gen 9 changed nothing that qualifies (constants.ts:473-480); PokeAPI disagrees for these three.
- generation_id 3 (EV yields changed in Gen 4): 193 Yanma, 200 Misdreavus, 242 Blissey, 315 Roselia, 355 Duskull, 356 Dusclops (e.g. `242,3,1,255,2`: Blissey HP 255 yielding 2 EVs through Gen 3).

Plugin: `resolveStatsForGen` (src/utils/stats.ts:15-19) applies `STAT_OVERRIDES` only, so 25 Gen 7-buffed species, Cresselia, Zacian and Zamazenta show current stats at earlier Active Gens. `evYield` is current (normalize.ts:1137) and unscoped (activeGenScope.ts:31-34; DetailScreen.svelte:431 passes `entry.evYield`; filterPokemon.ts:188). Mega stats are unscoped too (DetailScreen.svelte:463 uses `activeMegaData.stats`), and Mega Alakazam's SpDef changed in Gen 7. Active Gen 1 (offered, src/settings.ts:83) shows six stats where the game had five. Shape: Pokédex.

## 7. Species data with no per-era field: base friendship, catch rate, egg groups, growth rate

`/pokemon-species/clefairy` keys (in order): id, name, order, gender_rate, capture_rate, base_happiness, is_baby, is_legendary, is_mythical, hatch_counter, has_gender_differences, forms_switchable, growth_rate, pokedex_numbers, egg_groups, color, shape, evolves_from_species, evolution_chain, habitat, generation, names, pal_park_encounters, form_descriptions, flavor_text_entries, genera, varieties. No key starts with `past_`. Values: `base_happiness` 140, `capture_rate` 150, egg_groups `[{"name":"fairy","url":"https://pokeapi.co/api/v2/egg-group/6/"}]`.

- Base friendship: from Gen 8 every species at 70 dropped to 50, except non-Galarian Stunfisk and Timburr (Bulbapedia, List of Pokémon by base friendship, via search snippet: https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_base_friendship). Not served by era; a curated rule ("70 before Gen 8 where PokeAPI says 50") would be needed. The plugin does not read `base_happiness` (not in `RawSpecies`, types.ts:73-96).
- Catch rate: a few changes (Dragonair/Dragonite in Yellow; six Ultra Beasts to 45 in Ultra Sun/Ultra Moon; Bulbasaur 120 in Let's Go only) per Bulbapedia's List of Pokémon by catch rate (via search snippet: https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_catch_rate). Not served by era. Plugin shows current `capture_rate` (normalize.ts:1151, DetailScreen.svelte:505).
- Egg groups (Gen 2) and growth rate: current only, no past field. No change across generations was researched here; none is served. Plugin shows current egg groups (normalize.ts:1181, DetailScreen.svelte:509).

Shape: Pokédex for all; era-correct display is curation work, not data the API holds.

## 8. Other Pokédex-shaped per-game data PokeAPI serves (not in the seed list)

- Move effect text by era: `move.effect_changes` and `ability.effect_changes` (`/ability/stench`: one black-white entry, English "Has no effect in battle.", ability generation-iii), plus `past_values[].effect_entries` (Gust's old entry: "Inflicts regular damage with no additional effect."). Plugin shows only per-version-group flavor text as the move tooltip (normalize.ts:132-139).
- TM/HM numbers per game: `move.machines[]` (`/move/thunderbolt`: machine 508 red-blue, 509 yellow, 512 ruby-sapphire, 513 emerald), resolved through `/machine/{id}`. Not shown.
- Regional Pokédex numbers: `species.pokedex_numbers` (Clefairy: national 35, kanto 35, original-johto 41). Not shown.
- Pal Park areas (Gen 4) and FRLG habitat: `species.pal_park_encounters`, `species.habitat`. Not shown.

## 9. Z-Moves, Dynamax/G-Max, Tera: species- or move-level data only

Mechanics are out of scope per docs/multi-gen-expansion-plan.md (lines 80, 87, 95). Data attached to species or moves:

- Z-Moves: 36 `/move` entries named `*--physical`/`*--special` (count from `/move?limit=2000`, total 938 moves). `/move/breakneck-blitz--physical`: generation-vii, physical, normal, power null, pp 1, `learned_by_pokemon` empty. Signature Z-Moves are not linked to a species. Battle-only.
- Max moves: 19 `max-*` moves (max-guard, max-flare through max-steelspike). There are no `g-max-*` move resources: `/move/g-max-wildfire` returns 404, so a Gigantamax form's G-Max move is not served. Battle-only.
- Tera: no key mentions tera on `/pokemon/ogerpon`; Ogerpon's and Terapagos's fixed Tera types are not served. `/type/stellar` exists. Not served, battle-only.

## Sources

- PokeAPI live: https://pokeapi.co/api/v2/move/bite, /move/charm, /move/tackle, /move/gust, /move/curse, /move/hidden-power, /move/water-shuriken, /move/thunderbolt, /move/breakneck-blitz--physical, /move/g-max-wildfire (404), /move?limit=2000, /pokemon/clefairy, /pokemon/gengar, /pokemon/butterfree, /pokemon/arbok, /pokemon/slowking, /pokemon/cresselia, /pokemon/zacian, /pokemon/zamazenta, /pokemon/ogerpon, /pokemon-species/clefairy, /type/steel, /type/fairy, /type/ghost, /type?limit=50, /ability/stench, /version-group/3, /15, /19, /25.
- PokeAPI source CSVs: https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_types_past.csv, pokemon_abilities_past.csv, pokemon_stats_past.csv, move_changelog.csv, type_efficacy_past.csv.
- PokeAPI docs (https://pokeapi.co/docs/v2) returned 404 to WebFetch; field semantics above are read off live responses.
- Bulbapedia (403 to WebFetch; via search snippets): https://bulbapedia.bulbagarden.net/wiki/Damage_category, https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_base_friendship, https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_catch_rate.
