import { slugText } from "../utils/pokemonDisplay";
import { closestName } from "../utils/typoMatch";
import { itemKey } from "./nameKeys";

// The lookup the Data pack's move, ability and item names share (moveNames.ts,
// abilityNames.ts, itemNames.ts): which record a name means, what it is called
// on screen, and whether a search finds it.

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

// A record with any old names a past game printed for it.
export interface WrittenRecord extends NamedRecord {
	oldNames?: readonly string[];
}

export interface NameLookup {
	// A record by its exact PokeAPI name, or null for one there is none of.
	named: (name: string) => NamedRecord | null;
	// A record as a note may write it: its exact PokeAPI name first, then any
	// spelling whose letters and digits equal its PokeAPI name's, English
	// name's or an old name's, by the held items' key (findHoldableItem). null
	// for one no record has, or a key two records share.
	find: (written: string) => NamedRecord | null;
	// The record a misspelt one most likely meant ("Did you mean Thunderbolt?"):
	// the closest PokeAPI or English name of every record, by the members'
	// rule (closestName), so it needs no learnset and works offline. None for
	// a name under five letters and digits: the allowance gives such a name no
	// typo, but a completion is still 0 typos away ("thun" is inside Thunder).
	// None when the closest is a name two records share (a bare "As One" or a
	// typo of it names both riders); each record's own slug still suggests it.
	closest: (written: string) => NamedRecord | null;
	// The name to show: the English one of the record `find` gives, else the
	// name as written, read as a slug ("fire-stone", which the pack lacks, is
	// "Fire Stone").
	text: (written: string) => string;
	// Whether a search for `query` finds the record of this exact PokeAPI name:
	// its letters and digits are inside the English name's, the PokeAPI name's
	// or an old name's, so what is on screen is always found. A query with
	// none finds everything.
	matches: (name: string, query: string) => boolean;
}

// `records` is called at the first lookup, never before: importing a names
// module must not unpack a part of the Data pack.
export function nameLookup(records: () => readonly WrittenRecord[]): NameLookup {
	let byName: Map<string, NamedRecord> | null = null;
	const named = (name: string): NamedRecord | null => {
		byName ??= new Map(records().map((record) => [record.name, { name: record.name, label: record.label }]));
		return byName.get(name) ?? null;
	};
	// A key two records share maps to null: it finds neither.
	let byKey: Map<string, string | null> | null = null;
	const keyOwners = (): Map<string, string | null> => {
		if (!byKey) {
			const keys = new Map<string, string | null>();
			for (const { name, label, oldNames = [] } of records()) {
				for (const key of new Set([name, label, ...oldNames].map(itemKey))) {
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
		suggestible ??= records().flatMap(({ name, label }) => {
			const texts = new Set([name, label.toLowerCase(), writtenSlug(label)]);
			return [...texts].map((text): [string, string | null] => [text, keyOwners().get(itemKey(text)) === null ? null : name]);
		});
		const name = closestName(written, suggestible);
		return name === null ? null : named(name);
	};
	const text = (written: string): string => find(written)?.label ?? slugText(written);
	let searchKeys: Map<string, string[]> | null = null;
	const matches = (name: string, query: string): boolean => {
		searchKeys ??= new Map(records().map(({ name: own, label, oldNames = [] }) => [own, [label, own, ...oldNames].map(itemKey)]));
		const wanted = itemKey(query);
		return (searchKeys.get(name) ?? [itemKey(name)]).some((key) => key.includes(wanted));
	};
	return { named, find, closest, text, matches };
}
