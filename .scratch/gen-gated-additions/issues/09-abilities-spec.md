# Abilities by era, specified

Type: grilling
Status: resolved
Claimed: lhak1341 (session 2026-12-11, abilities grill)
Blocked by: —

## Question

Specify abilities by era to issue-ready: `past_abilities` layered on the Active Gen row (a null slot means the slot did not exist then), so hidden abilities disappear where the data says, second abilities added in Gen 4 disappear at Gen 3, and swaps apply (Gengar's Levitate through Gen 6); in the Abilities panel (and its "Hidden Ability (G5+)" label), the Ability filter, and the Compound Eyes/Pickup quirks.

From Per-era Pokémon data and stats by era, specified (07-pokemon-era-data-spec.md): its issue already saves `past_abilities` on the Pokémon and Mega records, so this one only reads it. The raw row's ability fields take the `*AllGens` names, and the plain names exist only once Active Gen is applied. Old values get no marker, and PokeAPI's errors are accepted.

From Typing and dated types by era, specified (08-typing-spec.md): a selected type that stops being offered keeps its chip until turned off. Decide whether a selected ability does the same: `BrowseScreen` builds the Ability options from unscoped rows today, so once scoped, an ability no row has at Active Gen drops out of the list while its filter still applies.

## Answer

(pending)

## Answer

Resolved 2026-12-11 with the user in one grill round; every recommendation was accepted. Agreed in conversation, not prototyped. PokeAPI figures come from [research/01-gen-catalog.md](../research/01-gen-catalog.md); they were not fetched again here.

- **What follows Active Gen:** abilities, everywhere they are read: Abilities panel, Ability filter and its list, Compound Eyes and Pickup quirks, Mega forms. There is no activation gen; PokeAPI dates each change.
- **Rule:** a `past_abilities` entry's `generation` is the last one its values held in, and it lists only the slots that changed. Per slot, Active Gen takes the entry with the earliest generation at or after it, else the current ability. A null ability means the slot was empty then, so it is left out.
- **Active Gen 1 and 2** show the Gen 3 abilities, though those games had none, as they show Gen 3 EV yields (07-pokemon-era-data-spec.md).
- **Newer Pokémon and forms** keep their oldest known abilities, hidden one included: at Active Gen 3, Sylveon still shows its hidden ability and Clefairy shows none.
- **Label:** "Hidden Ability (G5+)" becomes "Hidden Ability".
- **Ability filter list:** the abilities the enabled generations' Pokémon have at the Active Gen. A selected ability that leaves the list (an Active Gen switch, or a generation disabled) keeps its chip, still selected, until the user turns it off; the filter keeps applying and counting. The ability search box can still hide a selected chip, as today.
- **Gaps in the data are accepted:** a hidden ability goes before Gen 5 only where PokeAPI has the null entry. No rule hides the hidden abilities of all Gen 1-4 Pokémon below Gen 5. Which Pokémon lack the entry is not known yet (the research says "nearly every species" has it; Zapdos is one to check), so the implementation issue lists them.
- No marker on an old ability (from 07-pokemon-era-data-spec.md). Ability descriptions stay current: effect text by era is out of scope.
- No ADR: the rule is easy to change.

Implementation notes, proposed by the agent and not discussed:

- Blocked by the stats issue, which saves `past_abilities` and sets the `*AllGens` pattern.
- Two shapes carry abilities: `abilityNames` on the table row and `abilities` (name, hidden) on the detail entry and `MegaFormDetail`. Resolve all three through one pure function, or the panel and the filter can disagree.
- `abilityOptions` in `BrowseScreen.svelte` reads the unscoped `rows` today: read `scopedRows`, plus the selected abilities. The rest of the rule is in `filterAndOrderAbilityOptions`.
- `AbilitiesPanel` keys its lists by ability name, and Svelte throws on a repeated key: check that no Pokémon resolves to the same ability in two regular slots at any Active Gen.
- `RawPokemon`'s past entry needs `ability` typed as nullable.
- Tests: the rule on real values (Gengar at Gen 6 and 7, Clefairy at Gen 3, 4 and 5, a newer Pokémon at Gen 3, two entries layered on one Pokémon); panel and filter agree for one row (`activeGenScope.test.ts`); a selected ability with no Pokémon stays listed.
- Text to correct in the same change: `CONTEXT.md` (Active Gen scoping, Active Gen row) and the Active gen setting's description, which names only stats, moves and flavor text.
