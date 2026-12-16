import { itemKey } from "./holdableItems";

// The lookup the move and ability names tables share (moveNames.ts,
// abilityNames.ts), both from scripts/generate-move-ability-names.ts.

// PokeAPI name -> [its English name, then any old names a past game printed].
export type NameTable = Record<string, [label: string, ...oldNames: string[]]>;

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
}

export function nameLookup(table: Readonly<NameTable>): NameLookup {
	const named = (name: string): NamedRecord | null => {
		const entry = Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined;
		return entry ? { name, label: entry[0] } : null;
	};
	// A key two records share maps to null: it finds neither.
	let byKey: Map<string, string | null> | null = null;
	const find = (written: string): NamedRecord | null => {
		const exact = named(written);
		if (exact) return exact;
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
		const name = byKey.get(itemKey(written));
		return name ? named(name) : null;
	};
	return { named, find };
}
