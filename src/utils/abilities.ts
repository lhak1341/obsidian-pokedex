import type { AbilityEntry, DatedAbilities } from "../data/types";

// The abilities at the Active Gen, in slot order. Per slot, the past entry with
// the earliest generation at or after the Active Gen that lists the slot, else
// today's ability; a null one means the slot was empty then and is left out. So
// a generation older than a pokemon (or a form) shows its oldest known
// abilities, hidden one included: Sylveon keeps Pixilate at Active Gen 3.
//
// A regular ability repeated in a second slot is listed once: the Abilities
// panel keys its list by name, and a repeat would only say the same thing twice.
export function resolveDatedAbilities({ current, past }: DatedAbilities, activeGen: number): AbilityEntry[] {
	const slots = new Set([...current.map((a) => a.slot), ...past.flatMap((entry) => entry.slots.map((s) => s.slot))]);
	const stillDated = past.filter((entry) => entry.throughGen >= activeGen).flatMap((entry) => entry.slots);
	const resolved: (AbilityEntry & { slot: number })[] = [];
	for (const slot of slots) {
		const dated = stillDated.find((s) => s.slot === slot);
		const ability = dated ?? current.find((a) => a.slot === slot);
		if (ability?.name) resolved.push({ slot, name: ability.name, isHidden: ability.isHidden });
	}
	const seen = new Set<string>();
	return resolved
		.sort((a, b) => a.slot - b.slot)
		.filter((a) => {
			const key = `${a.isHidden}:${a.name}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.map(({ name, isHidden }) => ({ name, isHidden }));
}
