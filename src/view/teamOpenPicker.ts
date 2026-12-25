import { MOVE_SLOTS } from "../utils/teamNote";
import type { RosterMember } from "../utils/teamRoster";

// Which of the Team screen's three pickers is open, and for whom: one value,
// so opening any picker closes the others (TeamScreen.svelte). None is a View
// history entry. The move picker adds to an empty slot (`replacing` null) or
// replaces one move; the ability picker opens inside its member's card; the
// move and item pickers open under their member's row of cards when wide and
// as the whole screen (a sheet) on a phone.
interface PickerFor {
	path: string;
	slot: number;
	name: string;
}

export type OpenPicker =
	| (PickerFor & { kind: "move"; replacing: string | null })
	| (PickerFor & { kind: "item" })
	| (PickerFor & { kind: "ability" });

// What the rule reads of a member: the roster's own type passes through, so
// the screen gets its TeamMemberState back. Its `moves` are built one per
// `moveNames` entry (teamAnalysis), so the names count the slots.
export type PickerMember = Pick<RosterMember, "name" | "moveNames" | "row">;

// The pickers that take the whole screen on a phone: their opening saves the
// team's scroll position, and their closing puts it back.
export function isSheet(open: OpenPicker | null): boolean {
	return open?.kind === "move" || open?.kind === "item";
}

// The member an open picker picks for, or undefined once it should close:
// another team is open (`teamPath`, the open team's), its member has left
// that slot, and for the move picker, the member has no row (its generation
// was turned off), the replaced move is gone (a replace landed) or an add has
// filled the last slot. The screen draws the picker
// from this and closes it when this is undefined.
export function openPickerMember<M extends PickerMember>(
	open: OpenPicker | null,
	teamPath: string | undefined,
	roster: readonly M[],
): M | undefined {
	if (!open || teamPath !== open.path) return undefined;
	const member = roster[open.slot] as M | undefined;
	if (!member || member.name !== open.name) return undefined;
	if (open.kind !== "move") return member;
	if (!member.row) return undefined;
	const done = open.replacing !== null ? !member.moveNames.includes(open.replacing) : member.moveNames.length >= MOVE_SLOTS;
	return done ? undefined : member;
}
