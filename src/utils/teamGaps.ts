import type { TypeName } from "../data/constants";

// A team's gaps (CONTEXT.md "Team analysis"): the one reading of them, behind
// the type tables' flags, the headlines and Suggestions, so a suggestion never
// claims to close a gap the tables don't show. Called for every candidate in
// every place, so it stays one pass over the team.

// One counted member, as a gap sees it.
export interface TeamStanding {
	// Its multiplier against each attacking type of the era.
	defence: ReadonlyMap<TypeName, number>;
	// Its best multiplier against each defending type. Empty when it is known
	// to have no damaging move, null when that can't be said (an unknown move).
	offence: ReadonlyMap<TypeName, number> | null;
}

// Each kind's types, in the era's type order.
export interface TeamGaps {
	// Two or more members weak, and more than resist it or are immune.
	shared: readonly TypeName[];
	// No member resists it or is immune.
	unresisted: readonly TypeName[];
	// No member hits it super-effectively. null when offence can't be judged:
	// no member has a known attack, and one may have an unknown one.
	noHit: readonly TypeName[] | null;
}

export function teamGaps(types: readonly TypeName[], team: readonly TeamStanding[]): TeamGaps {
	const judged = team.some((m) => m.offence !== null && m.offence.size > 0) || team.every((m) => m.offence !== null);
	const shared: TypeName[] = [];
	const unresisted: TypeName[] = [];
	const noHit: TypeName[] = [];
	for (const type of types) {
		let weak = 0;
		let safe = 0;
		let hit = false;
		for (const { defence, offence } of team) {
			const taken = defence.get(type) ?? 1;
			if (taken > 1) weak++;
			else if (taken < 1) safe++;
			hit ||= (offence?.get(type) ?? 0) >= 2;
		}
		if (weak >= 2 && weak > safe) shared.push(type);
		if (safe === 0) unresisted.push(type);
		if (!hit) noHit.push(type);
	}
	return { shared, unresisted, noHit: judged ? noHit : null };
}

export type GapChange = Record<keyof TeamGaps, readonly TypeName[]>;

// What a change of members closes and opens. Offence is compared only where
// both teams' can be judged: a newcomer's own attacks would otherwise seem to
// open every gap they leave.
export function gapChange(before: TeamGaps, after: TeamGaps): { closed: GapChange; opened: GapChange } {
	const gone = (from: TeamGaps, to: TeamGaps): GapChange => {
		const { noHit } = to;
		return {
			shared: from.shared.filter((type) => !to.shared.includes(type)),
			unresisted: from.unresisted.filter((type) => !to.unresisted.includes(type)),
			noHit: from.noHit === null || noHit === null ? [] : from.noHit.filter((type) => !noHit.includes(type)),
		};
	};
	return { closed: gone(before, after), opened: gone(after, before) };
}

// How the headlines and Suggestions both word a gap, given its types' names.
export const unresistedText = (types: string) => `Nothing resists ${types}`;
export const noHitText = (types: string) => `No super-effective hit on ${types}`;
