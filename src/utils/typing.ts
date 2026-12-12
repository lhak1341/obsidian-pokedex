import { TYPE_INTRODUCED_GEN, TYPE_NAMES } from "../data/constants";
import type { DatedTypes } from "../data/types";

// The typing at the Active Gen: the past entry with the earliest generation at
// or after it, else today's. So a generation older than a pokemon (or a form)
// shows its oldest known typing: Sylveon is Fairy at Active Gen 3.
export function resolveDatedTypes({ current, past }: DatedTypes, activeGen: number): string[] {
	return past.find((entry) => entry.throughGen >= activeGen)?.types ?? current;
}

// The types the Type filter offers (and so the Type suggestion). A type is
// hidden only when it is newer than the Active Gen and newer than every
// enabled generation, since a later Pokémon keeps its oldest typing: with
// every generation enabled at Active Gen 3, Sylveon is Fairy and Fairy stays.
// A selected type is always offered, so its chip stays until turned off and
// the filter never changes on its own.
export function offeredTypes(
	activeGen: number,
	enabledGenerations: readonly number[],
	selectedTypes: readonly string[],
): string[] {
	const newest = Math.max(activeGen, ...enabledGenerations);
	return TYPE_NAMES.filter((type) => (TYPE_INTRODUCED_GEN[type] ?? 1) <= newest || selectedTypes.includes(type));
}
