import type { MemberMove, TeamMemberState } from "./teamAnalysis";
import { FIRST_CATEGORY_GEN } from "../data/constants";
import { hasHeldItems } from "../data/holdableItems";
import type { MoveCategory } from "../data/types";
import { hasAbilities, MOVE_SLOTS, teamGames } from "./teamNote";
import { itemText, itemWarning, memberText, unknownAbilityText, unknownMoveText } from "./teamWarningsRow";

// What a Member card (CONTEXT.md) says about its member: the status line
// under its head, and its ability, item and move cells, each with its text,
// title and state. TeamScreen draws it and does every write; the head (sprite,
// types, evolution line), the stats and the open picker are its own. The
// titles share the warnings row's phrases (teamWarningsRow.ts).

// Why the member isn't counted, by its Uncounted kind.
export type CardStatus =
	| { kind: "later-generation"; text: string }
	// The closest real name, offered as a one-tap fix, or null.
	| { kind: "unknown"; text: string; suggestion: string | null }
	| { kind: "generation-off"; text: string }
	// While the browse load streams, a member with no row is loading, not
	// failed.
	| { kind: "not-loaded"; text: string; loading: boolean };

export interface SetCell {
	text: string;
	// The button's hover title, and what its aria-label says after the cell's
	// own name.
	title: string;
	// "implied": the species' only ability, not written in the note. "flagged":
	// one the member can't have, or that no table knows.
	state: "set" | "implied" | "empty" | "flagged";
}

export interface MoveCell {
	move: MemberMove;
	title: string;
	// Its details are loading or failed. Separate from flagged: a learnset can
	// rule a move out before its details arrive, or when they never do.
	pending: boolean;
	flagged: boolean;
	// The category badge's, null for no badge.
	category: MoveCategory | null;
}

export interface MemberCard {
	// null for a member that counts.
	status: CardStatus | null;
	// null: not drawn.
	ability: SetCell | null;
	item: SetCell | null;
	moves: MoveCell[];
	// Moves are picked in a game the cached learnsets hold: none on Gens 1-2,
	// nor before the member's row loads.
	canPickMoves: boolean;
	// How many "+" to draw after the moves: none where moves can't be picked.
	emptyMoveSlots: number;
}

export interface MemberCardTeam {
	generation: number | null;
	// The team's game as the game dropdown names it ("Red/Blue").
	gameLabel: string;
	// The browse load is still streaming rows in.
	loading: boolean;
}

export function memberCard(member: TeamMemberState, team: MemberCardTeam): MemberCard {
	const { generation } = team;
	const canPickMoves = member.row !== null && generation !== null && teamGames(generation).length > 0;
	return {
		status: cardStatus(member, team),
		ability: abilityCell(member, generation),
		item: itemCell(member, generation),
		moves: member.moves.map((move) => moveCell(move, member, team)),
		canPickMoves,
		emptyMoveSlots: canPickMoves ? Math.max(0, MOVE_SLOTS - member.moves.length) : 0,
	};
}

function cardStatus(member: TeamMemberState, { generation, loading }: MemberCardTeam): CardStatus | null {
	switch (member.uncounted) {
		case null:
			return null;
		case "later-generation":
			return { kind: "later-generation", text: `not in Gen ${generation ?? ""}` };
		case "unknown":
			return { kind: "unknown", text: "Unknown Pokémon", suggestion: member.suggestion };
		case "generation-off":
			return { kind: "generation-off", text: `Gen ${member.memberGeneration ?? ""} is off` };
		case "not-loaded":
			return { kind: "not-loaded", text: loading ? "Loading..." : "Couldn't load", loading };
	}
}

// Written, or the species' only ability; "Choose" when there is a choice and
// none is written. Picking needs the member's row, so before it loads only a
// written ability is drawn (its picker removes it).
function abilityCell(member: TeamMemberState, generation: number | null): SetCell | null {
	const { ability } = member;
	if (!hasAbilities(generation) || !(member.row || ability?.written)) return null;
	if (!ability) return { text: "Choose", title: "Choose an ability", state: "empty" };
	const text = ability.label;
	const inGen = `in Gen ${generation ?? ""}`;
	if (ability.unknown) return { text, title: `${unknownAbilityText(member, text)} · not counted`, state: "flagged" };
	if (ability.illegal) return { text, title: `${text} · ${memberText(member)} can't have it ${inGen}`, state: "flagged" };
	if (!ability.written) return { text, title: `${text} · its only ability ${inGen}`, state: "implied" };
	return { text, title: text, state: "set" };
}

// Needs no row: the items table answers offline. A misspelt member's name is
// fixed first, so it is offered nothing to hold.
function itemCell(member: TeamMemberState, generation: number | null): SetCell | null {
	const { item } = member;
	if (!hasHeldItems(generation)) return null;
	if (!item) return member.uncounted === "unknown" ? null : { text: "Choose", title: "Choose a held item", state: "empty" };
	const text = itemText(item);
	if (item.illegal) return { text, title: `${text} · ${itemWarning(member, item, generation)}`, state: "flagged" };
	return { text, title: text, state: "set" };
}

function moveCell(move: MemberMove, member: TeamMemberState, team: MemberCardTeam): MoveCell {
	// A move has a category of its own from Gen 4; before, its type decided it
	// (CONTEXT.md "Move category"), so no badge, as in the move table.
	const dated = team.generation !== null && team.generation >= FIRST_CATEGORY_GEN;
	return {
		move,
		title: moveTitle(move, member, team, dated),
		pending: move.status === "loading" || move.status === "failed",
		flagged: move.illegal || move.status === "unknown",
		category: move.shown && dated ? move.shown.category : null,
	};
}

// A status move is named as one in any generation, badge or not.
function moveTitle(move: MemberMove, member: TeamMemberState, { gameLabel }: MemberCardTeam, dated: boolean): string {
	if (move.status === "unknown") return `${unknownMoveText(member, move.label)} · not counted`;
	const parts = [move.label];
	if (move.status === "failed") parts.push("couldn't load, not counted");
	if (move.status === "loading") parts.push("loading");
	if (move.shown) parts.push(dated || move.shown.category === "status" ? `${move.shown.type}, ${move.shown.category}` : move.shown.type);
	if (move.illegal) parts.push(`${memberText(member)} can't learn it in ${gameLabel}`);
	return parts.join(" · ");
}
