# Gen-by-gen catalog of Pokédex-shaped additions and era-changed data

Type: research
Status: resolved
Claimed: agent (fired at charting, 2026-12-11)
Blocked by: —

## Question

For each generation 2-9, what did the games add or change that a Pokédex (per-Pokémon or per-move reference, not battle simulation) could show, and does PokeAPI serve it per generation/version group? For each item: the gen it arrived in, the PokeAPI field (or "not served"), whether it is Pokédex-shaped or battle-only, and whether this plugin already shows it (and if so whether it ignores Active Gen today).

Seed list: move damage class (Gen 4) and whether any move's class changed after Gen 4; move `past_values`; Pokémon `past_types` (Fairy retypes in Gen 6, others); `past_abilities`; hidden abilities (Gen 5); Fairy type and type-chart changes (Gen 2, Gen 6); Dark/Steel (Gen 2); base-stat changes beyond the existing `STAT_OVERRIDES`; base friendship / catch rate / EV yield / egg-group changes; Z-Move, Dynamax and Tera data attached to a species or move (battle mechanics themselves are out of scope).

## Answer

Resolved 2026-12-11 by the research agent. Full findings with sources: [research/01-gen-catalog.md](../research/01-gen-catalog.md). Bulbapedia refused fetching (403), so its claims there come from search snippets and are marked; PokeAPI facts are from live responses and its source CSVs. The plugin-side claims (STAT_OVERRIDES has no Gen 7 entries; AbilitiesPanel always shows the hidden ability, labelled "Hidden Ability (G5+)") were checked against the code.

- **Served per era and ignored by the plugin today:** `move.past_values` (power, accuracy, PP, type, effect chance; 204 changes, dated by the game that changed them, `null` = unchanged); `pokemon.past_types` (24 browsable rows: 22 Fairy retypes in Gen 6, Magnemite/Magneton gaining Steel in Gen 2); `pokemon.past_abilities` (includes "no hidden ability before Gen 5" as a null slot-3 entry for ~421 Pokémon, plus real swaps such as Gengar's Levitate through Gen 6); `pokemon.past_stats` (base stats and EV yield per era, including the Gen 1 Special stat).
- **`STAT_OVERRIDES` is incomplete:** its 29 Gen 6 entries match PokeAPI, but it misses Gen 7's 25 changes (Arbok's Attack 85 → 95), Gen 9's Cresselia/Zacian/Zamazenta, and every EV-yield change. `past_stats` could replace it. The multi-gen plan's premise that `/pokemon` has no per-era stats is out of date.
- **Move Category:** `move.damage_class`, current value only; `past_values` has no category key. Water Shuriken (physical in Gen 6, special from Gen 7) has empty `past_values`, so a Gen 6 Category column needs a hand-kept exception; whether it is the only post-Gen 4 change is unconfirmed.
- **Types:** `type.generation` dates Dark/Steel (2) and Fairy (6); `type.past_damage_relations` holds chart changes (the plugin has no type chart).
- **Served current-only (no era data):** base friendship (Gen 8 drop 70 → 50), catch rate, egg groups, growth rate.
- **Battle-only, stays out of scope:** Z-Moves (no species link), Max moves (no `g-max-*` resources), fixed Tera types (not served).
- **Not served:** move priority/target changes (in PokeAPI's CSVs, dropped by the API).
