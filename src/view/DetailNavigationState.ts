import { teamNameFromPath } from "../utils/teamNote";

// Owns which screen/Pokemon is showing and the table's saved scroll position.
// The back/forward record itself is Obsidian's: each NavRecord is one entry in
// the tab's own navigation history (see CONTEXT.md's "View history" entry), so
// PokedexView.getState/setState hand records in and out and Obsidian keeps the
// stack. Plain, non-reactive class (same shape as PokedexLoadState) —
// PokedexApp.svelte mirrors these fields into its own $state after every
// call and is the only thing that touches rootEl/tick() directly, since this
// class stays DOM-free on purpose (testable with plain vitest).
export type ScrollInstruction = { kind: "reset" } | { kind: "restore"; top: number } | { kind: "none" };

// The Team list and a Team (CONTEXT.md) are screens too. A team is keyed by its
// note's path, which a rename or delete can leave stale: setState resolves a
// renamed path through TeamRenames, and teamScreenOutcome says what a deleted
// or no-longer-a-team path shows.
export type NavRecord =
	| { screen: "table"; pokemonId: null }
	| { screen: "detail"; pokemonId: number }
	| { screen: "teams" }
	| { screen: "team"; teamPath: string };

export type NavScreen = NavRecord["screen"];

export const TEAMS_RECORD: NavRecord = { screen: "teams" };

function sameRecord(a: NavRecord, b: NavRecord): boolean {
	if (a.screen !== b.screen) return false;
	if (a.screen === "detail" && b.screen === "detail") return a.pokemonId === b.pokemonId;
	if (a.screen === "team" && b.screen === "team") return a.teamPath === b.teamPath;
	return true;
}

export const TABLE_RECORD: NavRecord = { screen: "table", pokemonId: null };

// Where each team note renamed or moved this session went, old path to new,
// fed by the vault's `rename` event (main.ts) and shared by every Pokedex leaf:
// a history entry keeps the path it was made with (Obsidian's private
// `leaf.history` is not patched), and a leaf whose view was rebuilt after
// stepping through a note has a new DetailNavigationState but the same map.
// Per session: Obsidian keeps no leaf history across a restart.
export class TeamRenames {
	private moved = new Map<string, string>();

	// Any vault path: a note that is no team now may become one, and a map
	// entry for a path no record names is never read.
	record(oldPath: string, newPath: string): void {
		this.arrived(newPath);
		if (oldPath !== newPath) this.moved.set(oldPath, newPath);
	}

	// A note now at `path` (created, restored from trash, or renamed onto it)
	// is what a record for that path means, not where an earlier note there
	// went: the next "New team" reuses the name a renamed one left free.
	arrived(path: string): void {
		this.moved.delete(path);
	}

	// Follows a chain of renames to the latest path; `seen` only guards the
	// loop against a cycle `arrived` already breaks.
	resolve(path: string): string {
		const seen = new Set<string>();
		let current = path;
		for (let next = this.moved.get(current); next !== undefined && !seen.has(next); next = this.moved.get(current)) {
			seen.add(current);
			current = next;
		}
		return current;
	}
}

// What is at a team record's path now, as the Team screen's TeamSource says.
export type TeamPathStatus = "team" | "not-a-team" | "missing";

// A team record whose note is gone or no longer says `pokedex: team` is
// neither skipped nor dropped: the screen names the team from the path, so a
// note restored from trash to it brings the team back by itself.
export type TeamScreenOutcome = { kind: "open" } | { kind: "deleted"; name: string } | { kind: "not-a-team"; name: string };

export function teamScreenOutcome(path: string, status: (path: string) => TeamPathStatus): TeamScreenOutcome {
	const found = status(path);
	if (found === "team") return { kind: "open" };
	const name = teamNameFromPath(path);
	return found === "missing" ? { kind: "deleted", name } : { kind: "not-a-team", name };
}

// setState's input comes from Obsidian: a history entry this class wrote, the
// saved workspace on restart, or `{}` when the leaf is opened without state.
// Anything that is not a record is ignored rather than guessed at.
export function parseNavRecord(raw: unknown): NavRecord | null {
	if (typeof raw !== "object" || raw === null) return null;
	const { screen, pokemonId, teamPath } = raw as Record<string, unknown>;
	if (screen === "table") return TABLE_RECORD;
	if (screen === "teams") return TEAMS_RECORD;
	if (screen === "team" && typeof teamPath === "string" && teamPath !== "") return { screen: "team", teamPath };
	if (screen === "detail" && Number.isInteger(pokemonId) && (pokemonId as number) > 0) {
		return { screen: "detail", pokemonId: pokemonId as number };
	}
	return null;
}

export class DetailNavigationState {
	constructor(private renames: TeamRenames = new TeamRenames()) {}

	screen: NavScreen = "table";
	selectedId: number | null = null;
	teamPath: string | null = null;
	private tableScrollTop = 0;

	getState(): NavRecord {
		if (this.screen === "detail" && this.selectedId !== null) return { screen: "detail", pokemonId: this.selectedId };
		if (this.screen === "team" && this.teamPath !== null) return { screen: "team", teamPath: this.teamPath };
		if (this.screen === "teams") return TEAMS_RECORD;
		return TABLE_RECORD;
	}

	// currentScrollTop is the caller's rootEl.scrollTop read just before this
	// call — only stored when actually leaving the table (moving between
	// Pokemon also lands here, and must not clobber the saved table position
	// with detail's own scroll position). "none" means the record is the one
	// already showing, which PokedexView reads as "no history entry".
	setState(requested: NavRecord, currentScrollTop: number): ScrollInstruction {
		const record: NavRecord = requested.screen === "team" ? { screen: "team", teamPath: this.renames.resolve(requested.teamPath) } : requested;
		if (sameRecord(record, this.getState())) return { kind: "none" };
		if (record.screen === "table") {
			this.screen = "table";
			this.selectedId = null;
			this.teamPath = null;
			return { kind: "restore", top: this.tableScrollTop };
		}
		if (this.screen === "table") this.tableScrollTop = currentScrollTop;
		this.screen = record.screen;
		this.selectedId = record.screen === "detail" ? record.pokemonId : null;
		this.teamPath = record.screen === "team" ? record.teamPath : null;
		return { kind: "reset" };
	}

	// After a rename: the open team moves to its note's new path in place, no
	// history entry. True when the open team's path changed.
	followRenames(): boolean {
		if (this.screen !== "team" || this.teamPath === null) return false;
		const resolved = this.renames.resolve(this.teamPath);
		if (resolved === this.teamPath) return false;
		this.teamPath = resolved;
		return true;
	}

	// "Back to list" is a new table entry, not a step back, so back from the
	// table returns to the Pokemon just left.
	backToTable(): NavRecord {
		return TABLE_RECORD;
	}

	// The same for the Team list on a phone, where it is its own screen.
	backToTeams(): NavRecord {
		return TEAMS_RECORD;
	}
}
