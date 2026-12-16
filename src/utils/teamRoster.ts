import type { PokedexTableRow } from "../data/types";
import type { TeamMember, TeamNote } from "./teamNote";
import { resolveDatedTypes } from "./typing";

// A Team's members as the Team screen's roster cards draw them. Typing is
// resolved at the team's own generation (CONTEXT.md "Team analysis"), never
// Active Gen's, which is why this takes no Active Gen at all: rows go in
// unscoped and only the team's generation scopes them. A team with no valid
// generation gets no typing, rather than one guessed.

export interface RosterMember {
	// 0-based place in the team's members, duplicates each in their own.
	slot: number;
	// The PokeAPI name as the note has it (trimmed, lower-cased).
	name: string;
	// Its moves as the note has them (PokeAPI names), [] when none is set.
	moveNames: string[];
	// Its ability as read (readTeamNote's slug), null when none is set;
	// matched against the ability names table by teamAnalysis.
	abilityName: string | null;
	// Its held item as the note has it (a PokeAPI name), null when none is set.
	itemName: string | null;
	// The browse row for that name, or null when none is loaded: not yet, or
	// never (a misspelt name, a turned-off generation).
	row: PokedexTableRow | null;
	types: string[] | null;
}

export type RowsByPokemonName = ReadonlyMap<string, PokedexTableRow>;

export function indexRowsByPokemonName(rows: readonly PokedexTableRow[]): RowsByPokemonName {
	return new Map(rows.map((row) => [row.pokemonName, row]));
}

// Where a wide Team screen opens a member's picker: under the member's own
// row of cards, so it is never a row away from the card it picks for. The
// index of the last cell (card or free place) in that row, given the
// roster's column count and how many cells it draws.
export function pickerRowEnd(slot: number, columns: number, cells: number): number {
	const perRow = Math.max(1, columns);
	return Math.min(cells - 1, (Math.floor(slot / perRow) + 1) * perRow - 1);
}

export function teamRoster(team: Pick<TeamNote, "members" | "generation">, rows: RowsByPokemonName): RosterMember[] {
	const { generation } = team;
	return team.members.map(({ name, moves, ability, item }: TeamMember, slot) => {
		const row = rows.get(name) ?? null;
		return { slot, name, moveNames: moves, abilityName: ability, itemName: item, row, types: row && generation !== null ? resolveDatedTypes(row.typesAllGens, generation) : null };
	});
}
