import type { TypeName } from "../data/constants";
import type { PokedexTableRow } from "../data/types";
import { type TypeChartEra, typeChartEra, typeMultiplier } from "../data/typeChart";
import type { TeamNote } from "./teamNote";
import { type RosterMember, type RowsByPokemonName, teamRoster } from "./teamRoster";

// The Team analysis (CONTEXT.md), types only: what the Team screen draws
// below the roster. Judged on the team's own generation, its typing and its
// type chart, never Active Gen's, so this takes no Active Gen at all.
// DOM-free, so the whole reading is tested from rows.

// Why a member is left out of the totals, or null when it counts. A later-
// generation member (Alolan Rattata on a Gen 1 team) is left out rather than
// typed as if it were in the team's generation, which would quietly analyse
// a different Pokémon; its column still shows, faded.
export type Uncounted = "later-generation" | "not-loaded";

export interface TeamMemberState extends RosterMember {
	uncounted: Uncounted | null;
}

export interface DefenceRow {
	// The attacking type.
	type: TypeName;
	// Per slot, the member's multiplier against it: 0, 0.25, 0.5, 1, 2 or 4.
	// null where the member hasn't loaded. An uncounted member's value shows
	// but is in none of the counts.
	multipliers: (number | null)[];
	// Counts of counted members, never sums of multipliers: weak is 2x or 4x,
	// resist 1/2x or 1/4x, immune 0x.
	weak: number;
	resist: number;
	immune: number;
	// Two or more weak, and the weak outnumber those that resist or are immune.
	sharedWeakness: boolean;
	// No counted member resists it or is immune.
	unresisted: boolean;
}

// STAB coverage: how hard the counted members' own types hit one defending
// type.
export interface CoverageRow {
	type: TypeName;
	// The best multiplier any counted member's own type gets, and every slot
	// that gets it.
	best: number;
	bestSlots: number[];
	noSuperEffective: boolean;
	// Every counted member hits it at 1/2x or 0x.
	walled: boolean;
}

export interface TeamAnalysis {
	// At most three lines: the worst shared weakness, the unresisted types,
	// the types with no super-effective hit; "No shared weaknesses" when all
	// three are empty.
	headlines: string[];
	defence: DefenceRow[];
	coverage: CoverageRow[];
	footnote: string;
}

export const TEAM_ANALYSIS_FOOTNOTE = "Types only: abilities and moves aren't counted.";

export interface TeamView {
	members: TeamMemberState[];
	// "N of M members counted" when any member is left out.
	warnings: string[];
	analysis: TeamAnalysis | null;
}

// The product over the defender's types; a 0 anywhere makes it 0.
function defendingMultiplier(era: TypeChartEra, attacking: TypeName, types: readonly string[]): number {
	return types.reduce((product, type) => product * typeMultiplier(era, attacking, type as TypeName), 1);
}

// The best a member's own types hit a single defending type.
function attackingMultiplier(era: TypeChartEra, types: readonly string[], defending: TypeName): number {
	return Math.max(...types.map((type) => typeMultiplier(era, type as TypeName, defending)));
}

// How a table cell writes a multiplier: 4×, 2×, ½, ¼, 0. A defence cell leaves
// 1× blank (blankOne), so the cells that matter stand out.
export function formatMultiplier(value: number | null, blankOne: boolean): string {
	if (value === null || (blankOne && value === 1)) return "";
	if (value === 0.5) return "½";
	if (value === 0.25) return "¼";
	return value === 0 ? "0" : `${value}×`;
}

const typeLabel = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);

// Rows come in type order, so the first row with the most weak members wins
// a tie.
function headlinesOf(defence: readonly DefenceRow[], coverage: readonly CoverageRow[]): string[] {
	const lines: string[] = [];
	const worst = defence.filter((r) => r.sharedWeakness).reduce<DefenceRow | null>((w, r) => (w && w.weak >= r.weak ? w : r), null);
	if (worst) lines.push(`${worst.weak} members weak to ${typeLabel(worst.type)}`);
	const unresisted = defence.filter((r) => r.unresisted).map((r) => typeLabel(r.type));
	if (unresisted.length > 0) lines.push(`Nothing resists ${unresisted.join(", ")}`);
	const noHit = coverage.filter((r) => r.noSuperEffective).map((r) => typeLabel(r.type));
	if (noHit.length > 0) lines.push(`No super-effective hit on ${noHit.join(", ")}`);
	return lines.length > 0 ? lines : ["No shared weaknesses"];
}

// A Pokémon from after the team's generation (by the row's own generation,
// so Alolan Rattata is Gen 7): uncounted here, and marked "not in Gen N" in
// the Team screen's quick-add. No generation, no later one.
export function isLaterGeneration(row: Pick<PokedexTableRow, "generationId">, generation: number | null): boolean {
	return generation !== null && row.generationId > generation;
}

function uncounted(member: RosterMember, generation: number | null): Uncounted | null {
	if (!member.row) return "not-loaded";
	return isLaterGeneration(member.row, generation) ? "later-generation" : null;
}

export function analyseTeam(team: Pick<TeamNote, "members" | "generation">, rows: RowsByPokemonName): TeamView {
	const members: TeamMemberState[] = teamRoster(team, rows).map((m) => ({ ...m, uncounted: uncounted(m, team.generation) }));
	const era = team.generation === null ? undefined : typeChartEra(team.generation);
	if (!era) return { members, warnings: [], analysis: null };

	const counted = members.filter((m) => m.uncounted === null).length;
	const warnings = counted < members.length ? [`${counted} of ${members.length} members counted`] : [];
	// Nothing to judge: every count would be 0 and every type a finding.
	if (counted === 0) return { members, warnings, analysis: null };

	const defence = era.types.map((type): DefenceRow => {
		const multipliers = members.map((m) => (m.types ? defendingMultiplier(era, type, m.types) : null));
		const countedValues = multipliers.filter((x, slot): x is number => x !== null && members[slot]?.uncounted === null);
		const weak = countedValues.filter((x) => x > 1).length;
		const resist = countedValues.filter((x) => x > 0 && x < 1).length;
		const immune = countedValues.filter((x) => x === 0).length;
		return {
			type,
			multipliers,
			weak,
			resist,
			immune,
			sharedWeakness: weak >= 2 && weak > resist + immune,
			unresisted: resist + immune === 0,
		};
	});

	const attackers = members.flatMap((m) => (m.uncounted === null && m.types ? [{ slot: m.slot, types: m.types }] : []));
	const coverage = era.types.map((type): CoverageRow => {
		const hits = attackers.map((a) => ({ slot: a.slot, value: attackingMultiplier(era, a.types, type) }));
		const best = Math.max(...hits.map((h) => h.value));
		return {
			type,
			best,
			bestSlots: hits.filter((h) => h.value === best).map((h) => h.slot),
			noSuperEffective: best < 2,
			walled: best <= 0.5,
		};
	});

	return { members, warnings, analysis: { headlines: headlinesOf(defence, coverage), defence, coverage, footnote: TEAM_ANALYSIS_FOOTNOTE } };
}
