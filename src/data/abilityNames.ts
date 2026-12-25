import abilitiesData from "./abilityNames.json";
import { type NamedRecord, nameLookup, type NameTable } from "./nameTable";

// Every ability a Team member's hand-written ability can name (CONTEXT.md
// "Team member"), by its PokeAPI name, from
// scripts/generate-move-ability-names.ts (scripts/named-records.ts says which
// abilities).
// Committed rather than fetched, so a hand-written ability is matched, and
// shown by its English name, offline. generationTables.test.ts checks its
// shape and keys.

// name -> [its English name]. NameTable allows old names; no ability has one
// (generationTables.test.ts checks).
export type AbilityNameTable = NameTable;

// JSON imports type tuples as string[]; generationTables.test.ts checks the
// shape.
export const ABILITY_NAMES: Readonly<AbilityNameTable> = abilitiesData as unknown as AbilityNameTable;

export type AbilityName = NamedRecord;

const lookup = nameLookup(ABILITY_NAMES);

// An ability by its PokeAPI name, or null for one not in the table.
export const abilityName: (name: string) => AbilityName | null = lookup.named;

// An ability as a note may write it ("Thick Fat", "Thick-Fat", "thickfat" are
// all `thick-fat`). null for one the table doesn't know: misspelt, not
// main-series, newer than the table, or a bare "As One", which names two
// (SHARED_ABILITY_KEYS).
export const findAbility: (written: string) => AbilityName | null = lookup.find;

// The ability a misspelt one most likely meant ("Did you mean Static?"), by
// the shared rule (NameLookup.closest): none for a bare "As One".
export const closestAbility: (written: string) => AbilityName | null = lookup.closest;
