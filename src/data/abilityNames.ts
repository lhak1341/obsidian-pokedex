import { bundledPack } from "./bundledPack";
import { type NamedRecord, nameLookup } from "./nameTable";

// Every ability a Team member's hand-written ability can name (CONTEXT.md
// "Team member"), by its PokeAPI name: the Data pack's abilities
// (scripts/named-records.ts says which), so one is matched, and shown by its
// English name, offline. generationTables.test.ts checks their names and keys.

export type AbilityName = NamedRecord;

const lookup = nameLookup(() => bundledPack.records("abilities"));

// An ability by its PokeAPI name, or null for one the pack lacks.
export const abilityName: (name: string) => AbilityName | null = lookup.named;

// An ability as a note may write it ("Thick Fat", "Thick-Fat", "thickfat" are
// all `thick-fat`). null for one the pack doesn't know: misspelt, not
// main-series, newer than the pack, or a bare "As One", which names two
// (SHARED_ABILITY_KEYS).
export const findAbility: (written: string) => AbilityName | null = lookup.find;

// The ability a misspelt one most likely meant ("Did you mean Static?"), by
// the shared rule (NameLookup.closest): none for a bare "As One".
export const closestAbility: (written: string) => AbilityName | null = lookup.closest;

// An ability's name to show (NameLookup.text).
export const abilityText: (written: string) => string = lookup.text;
