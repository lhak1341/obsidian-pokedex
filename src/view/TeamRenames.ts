export interface FollowedNote {
	readonly path: string;
}

// Where each team note renamed or moved this session went, old path to new,
// fed by the vault's `rename` event (main.ts) and shared by every Pokedex leaf:
// a history entry keeps the path it was made with (Obsidian's private
// `leaf.history` is not patched), and a leaf whose view was rebuilt after
// stepping through a note has a new DetailNavigationState but the same map.
// Per session: Obsidian keeps no leaf history across a restart.
//
// A history entry is only a path, looked up when it is stepped to (resolve). A
// Team edit instead follows its note from the start (follow): once another note
// has taken the old path, that path no longer says which note was edited.
export class TeamRenames {
	private moved = new Map<string, string>();
	// By the path each is at now, one per note, so at most one per team edited.
	private followed = new Map<string, { path: string }>();

	// Any vault path: a note that is no team now may become one, and a map
	// entry for a path no record names is never read.
	record(oldPath: string, newPath: string): void {
		this.arrived(newPath);
		if (oldPath === newPath) return;
		this.moved.set(oldPath, newPath);
		const note = this.followed.get(oldPath);
		if (!note) return;
		this.followed.delete(oldPath);
		note.path = newPath;
		this.followed.set(newPath, note);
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

	// The note now at `path`, whose `path` changes with each later rename. A
	// deleted note's stays put, so one restored from trash there is found.
	follow(path: string): FollowedNote {
		const current = this.resolve(path);
		const note = this.followed.get(current) ?? { path: current };
		this.followed.set(current, note);
		return note;
	}
}
