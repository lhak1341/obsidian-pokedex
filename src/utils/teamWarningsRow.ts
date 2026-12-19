import type { AbilityName } from "../data/abilityNames";
import type { MoveName } from "../data/moveNames";
import { formatItemName, pokemonNameText } from "./pokemonDisplay";
import type { MemberItem, TeamMemberState, TeamView } from "./teamAnalysis";
import { describeTeamWarning, type TeamNote } from "./teamNote";

// The Team screen's warnings row (CONTEXT.md "Warnings row"): every line it
// shows, in order, and what its one Retry asks for again. The template loops
// over the lines and draws Retry after them; the chip titles share this
// file's phrases, not its lines, since a title is shaped per chip.

// A "Did you mean" fix on a line. The component does the write: a move's
// through the move menu's Replace, writing the PokeAPI name into that one
// entry (`move` as read, what it replaces); an ability's through the
// ability picker's write.
export type WarningFix =
	| { kind: "move"; member: TeamMemberState; move: string; label: string; suggestion: MoveName }
	| { kind: "ability"; member: TeamMemberState; suggestion: AbilityName };

export interface WarningLine {
	text: string;
	fix: WarningFix | null;
}

export interface WarningsRow {
	lines: WarningLine[];
	// What Retry asks for again, so not lines.length: each member not loaded
	// (named on its card, not in the row), each move whose details failed once
	// however many members have it (one load per move), and each evolution
	// line that failed. 0 leaves Retry out.
	retryCount: number;
	// Some member's browse row is what failed: Retry runs the browse load's
	// Retry too, which asks again for every missing browse row.
	retriesBrowse: boolean;
}

export interface WarningsRowInput {
	note: Pick<TeamNote, "warnings" | "generation">;
	// The analysis (analyseTeam); null while no team is open.
	view: Pick<TeamView, "members" | "warnings" | "failedMoves" | "unknownMoves" | "unknownAbilities"> | null;
	// The evolution lines that failed, by row id (TeamLoadState).
	failedChainIds: Iterable<number>;
	// The browse load is still streaming rows in: a member with no row yet is
	// loading, not failed.
	loading: boolean;
	// The team's game as the game dropdown names it ("Red/Blue").
	gameLabel: string;
}

// The order: the note's own warnings, then how many members are counted;
// then moves, abilities and held items, each kind's unknown lines (with a
// "Did you mean" fix when one is close) just before its can't-have lines;
// couldn't-load lines last, just before Retry.
export function warningsRow({ note, view, failedChainIds, loading, gameLabel }: WarningsRowInput): WarningsRow {
	const roster = view?.members ?? [];
	const lines: WarningLine[] = [];
	const add = (text: string, fix: WarningFix | null = null) => lines.push({ text, fix });
	for (const warning of note.warnings) add(describeTeamWarning(warning));
	for (const warning of view?.warnings ?? []) add(warning);
	// Hand-written values the tables don't know are kept and not counted;
	// those a member can't have in the team's generation or game are kept and
	// counted (CONTEXT.md "Team member"). Each is named here, since a chip's
	// title has no hover on a phone.
	for (const unknown of view?.unknownMoves ?? []) {
		const member = roster[unknown.slot];
		if (!member) continue;
		const { suggestion } = unknown;
		add(unknownMoveText(member, unknown.label), suggestion ? { kind: "move", member, move: unknown.move, label: unknown.label, suggestion } : null);
	}
	for (const member of roster) {
		for (const move of member.moves) if (move.illegal) add(`${memberText(member)} can't learn ${move.label} in ${gameLabel}`);
	}
	for (const unknown of view?.unknownAbilities ?? []) {
		const member = roster[unknown.slot];
		if (!member) continue;
		const { suggestion } = unknown;
		add(unknownAbilityText(member, unknown.label), suggestion ? { kind: "ability", member, suggestion } : null);
	}
	for (const member of roster) {
		if (member.ability?.illegal) add(`${memberText(member)} can't have ${member.ability.label} in Gen ${note.generation ?? ""}`);
	}
	for (const member of roster) {
		if (member.item?.illegal) add(itemWarning(member, member.item, note.generation));
	}
	const failedMoves = view?.failedMoves ?? [];
	for (const failed of failedMoves) {
		const member = roster[failed.slot];
		add(`${failed.label} (${member ? memberText(member) : failed.label}) not counted: couldn't load`);
	}
	// One line per failed line, named by its first member on the roster (a
	// duplicate shares its chain).
	let failedLines = 0;
	for (const id of failedChainIds) {
		const member = roster.find((m) => m.row?.id === id);
		if (!member) continue;
		failedLines++;
		add(`${memberText(member)}'s evolution line couldn't load`);
	}
	const failedMembers = loading ? 0 : roster.filter((m) => m.uncounted === "not-loaded").length;
	const failedMoveNames = new Set(failedMoves.map((f) => f.move)).size;
	return { lines, retryCount: failedMembers + failedMoveNames + failedLines, retriesBrowse: failedMembers > 0 };
}

// The member's name as text no CSS capitalizes (a warning, a title).
export function memberText(member: Pick<TeamMemberState, "row" | "name">): string {
	return member.row ? pokemonNameText(member.row) : member.name;
}

export function unknownMoveText(member: Pick<TeamMemberState, "row" | "name">, label: string): string {
	return `${memberText(member)}'s move ${label} isn't a move`;
}

export function unknownAbilityText(member: Pick<TeamMemberState, "row" | "name">, label: string): string {
	return `${memberText(member)}'s ability ${label} isn't an ability`;
}

// An item's name as the game prints it: the table's, else the slug as
// written, split into words.
export function itemText(item: MemberItem): string {
	return item.known?.label ?? formatItemName(item.name);
}

export function itemWarning(member: Pick<TeamMemberState, "row" | "name">, item: MemberItem, generation: number | null): string {
	return item.illegal === "unknown"
		? `${memberText(member)}'s item ${itemText(item)} isn't a held item`
		: `${memberText(member)} can't hold ${itemText(item)} in Gen ${generation ?? ""}: it's from Gen ${item.known?.generation ?? ""}`;
}
