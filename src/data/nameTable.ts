import { closestName } from "../utils/typoMatch";
import { itemKey } from "./holdableItems";

// The lookup the move and ability names tables share (moveNames.ts,
// abilityNames.ts), both from scripts/generate-move-ability-names.ts.

// PokeAPI name -> [its English name, then any old names a past game printed].
export type NameTable = Record<string, [label: string, ...oldNames: string[]]>;

// A name as the PokeAPI slug it is written as: lower-cased, punctuation but
// hyphens dropped, spaces as hyphens ("King's Shield" is kings-shield). How
// a Team note reads a written move, ability or item (teamNote.ts), so a
// suggestion compares a slug with a slug. "" for a name with nothing left.
export function writtenSlug(name: string): string {
	return name.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");
}

export interface NamedRecord {
	// The PokeAPI name: what details, learnsets, ability lists and the pickers
	// use.
	name: string;
	// The English name, as every chip, title and warning shows it.
	label: string;
}

// Here, not in abilityNames.ts, so the generator can read it without
// importing the JSON it writes. The one key two abilities may share (#69): As One is one English name for
// two abilities, one per rider. The shared key matches neither, so a bare "As
// One" is never guessed at; each slug still matches its own. The generator
// fails on any other shared key, and on this one once it stops being shared.
export const SHARED_ABILITY_KEYS: Readonly<Record<string, readonly string[]>> = {
	asone: ["as-one-glastrier", "as-one-spectrier"],
};

export interface NameLookup {
	// A record by its exact PokeAPI name, or null for one not in the table.
	named: (name: string) => NamedRecord | null;
	// A record as a note may write it: its exact PokeAPI name first, then any
	// spelling whose letters and digits equal its PokeAPI name's, English
	// name's or an old name's, by the held items' key (findHoldableItem). null
	// for one the table doesn't know, or a key two records share.
	find: (written: string) => NamedRecord | null;
	// The record a misspelt one most likely meant ("Did you mean Thunderbolt?"):
	// the closest PokeAPI or English name in the whole table, by the members'
	// rule (closestName), so it needs no learnset and works offline. None for
	// a name under five letters and digits: the allowance gives such a name no
	// typo, but a completion is still 0 typos away ("thun" is inside Thunder).
	// None when the closest is a name two records share (a bare "As One" or a
	// typo of it names both riders); each record's own slug still suggests it.
	closest: (written: string) => NamedRecord | null;
}

export function nameLookup(table: Readonly<NameTable>): NameLookup {
	const named = (name: string): NamedRecord | null => {
		const entry = Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined;
		return entry ? { name, label: entry[0] } : null;
	};
	// A key two records share maps to null: it finds neither.
	let byKey: Map<string, string | null> | null = null;
	const keyOwners = (): Map<string, string | null> => {
		if (!byKey) {
			const keys = new Map<string, string | null>();
			for (const [name, texts] of Object.entries(table)) {
				for (const key of new Set([name, ...texts].map(itemKey))) {
					const owner = keys.get(key);
					keys.set(key, owner === undefined || owner === name ? name : null);
				}
			}
			byKey = keys;
		}
		return byKey;
	};
	const find = (written: string): NamedRecord | null => {
		const exact = named(written);
		if (exact) return exact;
		const name = keyOwners().get(itemKey(written));
		return name ? named(name) : null;
	};
	// A shared key's text stays a candidate that suggests nothing: when it is
	// the closest ("as onee"), no rider is guessed at.
	let suggestible: [text: string, name: string | null][] | null = null;
	const closest = (written: string): NamedRecord | null => {
		if (itemKey(written).length < 5) return null;
		// The English name also as a note reads it (writtenSlug: "As One" is
		// as-one), so a written slug is compared with a slug.
		suggestible ??= Object.entries(table).flatMap(([name, [label]]) => {
			const texts = new Set([name, label.toLowerCase(), writtenSlug(label)]);
			return [...texts].map((text): [string, string | null] => [text, keyOwners().get(itemKey(text)) === null ? null : name]);
		});
		const name = closestName(written, suggestible);
		return name === null ? null : named(name);
	};
	return { named, find, closest };
}
