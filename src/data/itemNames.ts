import { bundledPack } from "./bundledPack";
import { nameLookup } from "./nameTable";

// What every item of the Data pack is called: those held in the wild as well
// as those a Team member can hold. Whether a member can hold one is
// holdableItems.ts's question, and 30 wild held items it can't.

const lookup = nameLookup(() => bundledPack.records("items"));

// An item's name to show, and whether a search finds it (NameLookup.text,
// NameLookup.matches). An evolution's item the pack has no record of (Fire
// Stone) shows its slug's words.
export const itemText: (written: string) => string = lookup.text;
export const itemMatches: (name: string, query: string) => boolean = lookup.matches;
