import type { PokedexTableRow } from "../data/types";
import type { TeamNote } from "./teamNote";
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
	// The browse row for that name, or null when none is loaded: not yet, or
	// never (a misspelt name, a turned-off generation).
	row: PokedexTableRow | null;
	types: string[] | null;
}

export type RowsByPokemonName = ReadonlyMap<string, PokedexTableRow>;

export function indexRowsByPokemonName(rows: readonly PokedexTableRow[]): RowsByPokemonName {
	return new Map(rows.map((row) => [row.pokemonName, row]));
}

export function teamRoster(team: Pick<TeamNote, "members" | "generation">, rows: RowsByPokemonName): RosterMember[] {
	const { generation } = team;
	return team.members.map((name, slot) => {
		const row = rows.get(name) ?? null;
		return { slot, name, row, types: row && generation !== null ? resolveDatedTypes(row.typesAllGens, generation) : null };
	});
}
