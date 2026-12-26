import { abilityText } from "../data/abilityNames";
import { itemText } from "../data/itemNames";
import { moveText } from "../data/moveNames";
import type { PokedexTableRow } from "../data/types";
import { pokemonNameText } from "../utils/pokemonDisplay";
import {
	addTeamMemberMove,
	appendTeamMember,
	type RemovedMember,
	removeTeamMember,
	removeTeamMemberMove,
	replaceTeamMember,
	replaceTeamMemberMove,
	restoreTeamMember,
	setTeamGame,
	setTeamGeneration,
	setTeamMemberAbility,
	setTeamMemberItem,
	swapTeamMember,
	type TeamNote,
	unswapTeamMember,
} from "../utils/teamNote";
import type { RosterMember } from "../utils/teamRoster";
import { memberText } from "../utils/teamWarningsRow";
import type { FollowedNote } from "./TeamRenames";
import type { TeamSource } from "./VaultTeams";

// Every Team edit (CONTEXT.md) the Team screen makes: which note change it is,
// which wait for the note's re-read, how it is undone, and what to say when it
// fails. What each change does to the note is utils/teamNote.ts's; showing the
// Notices, and closing pickers, is the caller's.
//
// An edit is pending from the tap until TeamSource.edit resolves, which is once
// the note's new state can be read. Until the screen has drawn that, a card's
// slot can be out of date, so while a team has an edit pending:
// - after one that moves members to other slots (a removal, or its Undo),
//   every edit that targets a slot is ignored: teamNote checks the slot still
//   holds that Pokémon's name, which a second copy of it passes;
// - a repeat of the pending edit is ignored, except adding a Pokémon, since a
//   team may hold two of one;
// - a second suggestion is ignored, whichever it is: it was judged on the team
//   the first one changes.
// "The team" is the note, followed through a rename (TeamSource.follow), never
// the path the edit started at: an Undo is offered for seconds, and by then the
// note may have moved and a new team taken its old path.
//
// The rule is applied here, in the handler, since a control drawn disabled is
// drawn only after the event.
//
// One instance per mounted Team screen. A plain class, so a Svelte caller
// mirrors snapshot() in $state.raw, reassigned on each onUpdate.

export type EditedMember = Pick<RosterMember, "slot" | "name" | "row">;
type Slot = Pick<RosterMember, "slot" | "name">;
type Named = Pick<PokedexTableRow, "name" | "formLabel">;

export type TeamEdit =
	| { kind: "generation"; generation: number }
	| { kind: "game"; game: string }
	// Quick-add: at the end of the team.
	| { kind: "add"; row: Named & Pick<PokedexTableRow, "pokemonName"> }
	| { kind: "remove"; member: EditedMember }
	// A suggested Pokémon joins (`replaces` null), or takes a member's place
	// without its ability, item and moves.
	| { kind: "suggestion"; row: Named & Pick<PokedexTableRow, "pokemonName">; replaces: EditedMember | null }
	// The evolution strip's tap: another stage of the member's line, keeping its
	// ability, item and moves. `to` is the stage's PokeAPI name.
	| { kind: "stage"; member: Slot; to: string; stage: Named }
	// "Did you mean pikachu?"
	| { kind: "fix-name"; member: Slot; to: string }
	| { kind: "ability"; member: Slot; ability: string | null }
	| { kind: "item"; member: Slot; item: string | null }
	// The move picker's tap: into an empty slot (`replacing` null) or in place
	// of one move.
	| { kind: "pick-move"; member: Slot; move: string; replacing: string | null }
	// "Did you mean Thunderbolt?": `move` as read, `label` as shown.
	| { kind: "fix-move"; member: Slot; move: string; label: string; to: string }
	| { kind: "remove-move"; member: Slot; move: string; label: string };

export interface TeamUndo {
	// What was done, for the Notice that offers the Undo.
	text: string;
	// Never ignored, and works after the Team screen has closed: the Undo is
	// offered once.
	run: () => Promise<TeamEditResult>;
}

export type TeamEditResult =
	| { kind: "done"; undo: TeamUndo | null }
	// It would have acted on a team not drawn yet: nothing was written.
	| { kind: "ignored" }
	// `message` is the Notice's text.
	| { kind: "failed"; message: string };

export interface TeamEditsSnapshot {
	// Teams, by path, whose members are moving slots: Remove is drawn disabled.
	movingSlots: ReadonlySet<string>;
	// Teams with a suggestion being written: suggestions are drawn disabled.
	suggesting: ReadonlySet<string>;
	// Moves picked and not yet drawn on their card, so not pickable again.
	pickedMoves: readonly { path: string; slot: number; move: string }[];
}

interface Pending {
	note: FollowedNote;
	// What makes another edit a repeat of this one.
	key: string;
	movesSlots: boolean;
	// null for an Undo.
	edit: TeamEdit | null;
}

type Frontmatter = Record<string, unknown>;

export class TeamEdits {
	private readonly pending = new Set<Pending>();

	constructor(
		private readonly teams: Pick<TeamSource, "edit" | "follow">,
		// An edit started, or ended (`reread`): then the caller re-reads the teams
		// in the same step, so what the edit held back acts on the new cards.
		private readonly onUpdate: (reread: boolean) => void = () => {},
	) {}

	snapshot(): TeamEditsSnapshot {
		const pending = [...this.pending];
		return {
			movingSlots: new Set(pending.filter((p) => p.movesSlots).map((p) => p.note.path)),
			suggesting: new Set(pending.filter((p) => p.edit?.kind === "suggestion").map((p) => p.note.path)),
			pickedMoves: pending.flatMap(({ note, edit }) => (edit?.kind === "pick-move" ? [{ path: note.path, slot: edit.member.slot, move: edit.move }] : [])),
		};
	}

	// Never rejects.
	async run(team: Pick<TeamNote, "path" | "name">, edit: TeamEdit): Promise<TeamEditResult> {
		const note = this.teams.follow(team.path);
		const key = editKey(edit);
		if (this.waits(note, key, edit)) return { kind: "ignored" };
		const pending: Pending = { note, key, movesSlots: edit.kind === "remove", edit };
		if (edit.kind === "remove") {
			const { slot, name } = edit.member;
			const text = memberText(edit.member);
			return this.write(pending, `remove ${text}`, (fm) => removeTeamMember(fm, slot, name), (removed) => ({
				text: `Removed ${text} from ${team.name}. `,
				run: () => this.undo(note, true, text, (fm) => restoreTeamMember(fm, removed)),
			}));
		}
		if (edit.kind === "suggestion" && edit.replaces) {
			const { row, replaces } = edit;
			const oldText = memberText(replaces);
			const text = pokemonNameText(row);
			return this.write(pending, `add ${text}`, (fm): RemovedMember => swapTeamMember(fm, replaces.slot, replaces.name, row.pokemonName), (removed) => ({
				text: `${text} took ${oldText}'s place in ${team.name}. `,
				run: () => this.undo(note, false, oldText, (fm) => unswapTeamMember(fm, removed, row.pokemonName)),
			}));
		}
		const { what, change } = plainEdit(edit);
		return this.write(pending, what, change, () => null);
	}

	private waits(note: FollowedNote, key: string, edit: TeamEdit): boolean {
		return [...this.pending].some(
			(p) =>
				p.note.path === note.path &&
				((p.movesSlots && targetsSlot(edit)) ||
					(p.key === key && edit.kind !== "add") ||
					(p.edit?.kind === "suggestion" && edit.kind === "suggestion")),
		);
	}

	private undo(note: FollowedNote, movesSlots: boolean, name: string, change: (frontmatter: Frontmatter) => void): Promise<TeamEditResult> {
		return this.write({ note, key: "undo", movesSlots, edit: null }, `put ${name} back`, change, () => null);
	}

	// `what` completes "Couldn't …".
	private async write<T>(
		pending: Pending,
		what: string,
		change: (frontmatter: Frontmatter) => T,
		undoOf: (result: T) => TeamUndo | null,
	): Promise<TeamEditResult> {
		this.pending.add(pending);
		this.onUpdate(false);
		try {
			return { kind: "done", undo: undoOf(await this.teams.edit(pending.note.path, change)) };
		} catch (error) {
			return { kind: "failed", message: `Couldn't ${what}: ${error instanceof Error ? error.message : String(error)}` };
		} finally {
			this.pending.delete(pending);
			this.onUpdate(true);
		}
	}
}

function targetsSlot(edit: TeamEdit): boolean {
	return "member" in edit || (edit.kind === "suggestion" && edit.replaces !== null);
}

// The edit's own values, without the member's row: the same tap has the same
// key whatever was re-read in between.
function editKey(edit: TeamEdit): string {
	switch (edit.kind) {
		case "generation":
			return JSON.stringify([edit.kind, edit.generation]);
		case "game":
			return JSON.stringify([edit.kind, edit.game]);
		case "add":
			return JSON.stringify([edit.kind, edit.row.pokemonName]);
		case "suggestion":
			return JSON.stringify([edit.kind, edit.row.pokemonName, edit.replaces?.slot ?? null]);
		case "remove":
			return JSON.stringify([edit.kind, edit.member.slot]);
		case "stage":
		case "fix-name":
			return JSON.stringify([edit.kind, edit.member.slot, edit.to]);
		case "ability":
			return JSON.stringify([edit.kind, edit.member.slot, edit.ability]);
		case "item":
			return JSON.stringify([edit.kind, edit.member.slot, edit.item]);
		case "pick-move":
			return JSON.stringify([edit.kind, edit.member.slot, edit.move, edit.replacing]);
		case "fix-move":
			return JSON.stringify([edit.kind, edit.member.slot, edit.move, edit.to]);
		case "remove-move":
			return JSON.stringify([edit.kind, edit.member.slot, edit.move]);
	}
}

// The edits with no Undo: what each changes, and how "Couldn't …" names it.
function plainEdit(edit: Exclude<TeamEdit, { kind: "remove" }>): { what: string; change: (frontmatter: Frontmatter) => void } {
	switch (edit.kind) {
		case "generation":
			return { what: "set the generation", change: (fm) => setTeamGeneration(fm, edit.generation) };
		case "game":
			return { what: "set the game", change: (fm) => setTeamGame(fm, edit.game) };
		case "add":
		case "suggestion":
			return { what: `add ${pokemonNameText(edit.row)}`, change: (fm) => appendTeamMember(fm, edit.row.pokemonName) };
		case "stage":
			return { what: `swap in ${pokemonNameText(edit.stage)}`, change: (fm) => replaceTeamMember(fm, edit.member.slot, edit.member.name, edit.to) };
		case "fix-name":
			return { what: `change ${edit.member.name}`, change: (fm) => replaceTeamMember(fm, edit.member.slot, edit.member.name, edit.to) };
		case "ability": {
			const { member, ability } = edit;
			const what = ability === null ? "remove the ability" : `set ${abilityText(ability)}`;
			return { what, change: (fm) => setTeamMemberAbility(fm, member.slot, member.name, ability) };
		}
		case "item": {
			const { member, item } = edit;
			const what = item === null ? "remove the item" : `set ${itemText(item)}`;
			return { what, change: (fm) => setTeamMemberItem(fm, member.slot, member.name, item) };
		}
		case "pick-move": {
			const { member, move, replacing } = edit;
			const text = moveText(move);
			return replacing === null
				? { what: `add ${text}`, change: (fm) => addTeamMemberMove(fm, member.slot, member.name, move) }
				: { what: `swap in ${text}`, change: (fm) => replaceTeamMemberMove(fm, member.slot, member.name, replacing, move) };
		}
		case "fix-move":
			return { what: `change ${edit.label}`, change: (fm) => replaceTeamMemberMove(fm, edit.member.slot, edit.member.name, edit.move, edit.to) };
		case "remove-move":
			return { what: `remove ${edit.label}`, change: (fm) => removeTeamMemberMove(fm, edit.member.slot, edit.member.name, edit.move) };
	}
}
