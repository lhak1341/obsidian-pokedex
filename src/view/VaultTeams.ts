import { type App, debounce, type EventRef, type TFile } from "obsidian";
import type { TeamPathStatus } from "./DetailNavigationState";
import type { FollowedNote, TeamRenames } from "./TeamRenames";
import { appendTeamMember, newTeamPath, readTeamNote, renamedTeamPath, startTeam, type TeamNote, teamFolderPath } from "../utils/teamNote";

// Where the Team screen gets its Teams (CONTEXT.md): every note whose
// frontmatter says `pokedex: team`, in any folder, read from metadataCache.
// The reading and writing rules are utils/teamNote.ts's; this is only the
// vault side, so the screen takes the TeamSource port and nothing here is
// tested without Obsidian (checked live, docs/live-verification.md).
export interface TeamSource {
	list(): TeamNote[];
	// What a team record's path holds now: a team, a note that no longer says
	// `pokedex: team`, or nothing (deleted, or not restored from trash yet).
	status(path: string): TeamPathStatus;
	// Calls back after a note changes, is deleted or renamed, debounced (the
	// cache's "changed" fires per keystroke). Returns the unsubscribe.
	subscribe(listener: () => void): () => void;
	// The note at `path`, followed through later renames: what a Team edit and
	// its Undo act on (TeamRenames.follow).
	follow(path: string): FollowedNote;
	// Changes the note's frontmatter with one of teamNote.ts's writers, which
	// changes the object it is given and throws, writing nothing, when it can't.
	// Resolves what it returned, once list() has the change (or nothing
	// changed), so a caller that re-reads then never draws the old team.
	edit<T>(path: string, change: (frontmatter: Record<string, unknown>) => T): Promise<T>;
	// Renames the note, so the team, in its folder, links to it following.
	// Rejects with a message for the user on a name a note can't have or a taken
	// one (renamedTeamPath).
	renameTeam(path: string, name: string): Promise<void>;
	// Deletes the team's note the way Obsidian deletes any file: to the vault's
	// or the system's trash, or for good, by the "Deleted files" setting.
	deleteTeam(path: string): Promise<void>;
	// Creates "New team" (numbered on a collision) in the Team folder setting's
	// folder, made if missing, at `generation` with `pokemonName` as its one
	// member, or none (null). Resolves the new note's path once list() has it.
	createTeam(folderSetting: string, generation: number, pokemonName: string | null): Promise<string>;
}

const CHANGE_DEBOUNCE_MS = 300;
// How long createTeam and edit wait for Obsidian to index the note. Past it
// they resolve anyway: the screen's own re-read then catches up.
const INDEX_TIMEOUT_MS = 2000;

export class VaultTeams implements TeamSource {
	// Each note's team as the last edit wrote it, for edit()'s wait.
	private readonly written = new WeakMap<TFile, string>();

	constructor(
		private app: App,
		private renames: TeamRenames,
	) {}

	private read(file: TFile): TeamNote | null {
		const parent = file.parent;
		const folder = parent && !parent.isRoot() ? parent.name : "";
		return readTeamNote({ path: file.path, basename: file.basename, folder }, this.app.metadataCache.getFileCache(file)?.frontmatter);
	}

	list(): TeamNote[] {
		return this.app.vault.getMarkdownFiles().flatMap((file) => this.read(file) ?? []);
	}

	status(path: string): TeamPathStatus {
		const file = this.app.vault.getFileByPath(path);
		if (!file) return "missing";
		return this.read(file) ? "team" : "not-a-team";
	}

	follow(path: string): FollowedNote {
		return this.renames.follow(path);
	}

	subscribe(listener: () => void): () => void {
		const notify = debounce(() => listener(), CHANGE_DEBOUNCE_MS, true);
		const { metadataCache, vault } = this.app;
		const cacheRefs: EventRef[] = [
			metadataCache.on("changed", () => { notify(); }),
			// After the vault's first index, so teams read before it show up.
			metadataCache.on("resolved", () => { notify(); }),
		];
		const vaultRefs: EventRef[] = [
			vault.on("delete", () => { notify(); }),
			vault.on("rename", () => { notify(); }),
		];
		return () => {
			notify.cancel();
			for (const ref of cacheRefs) metadataCache.offref(ref);
			for (const ref of vaultRefs) vault.offref(ref);
		};
	}

	async renameTeam(path: string, name: string): Promise<void> {
		const { vault, fileManager } = this.app;
		const file = vault.getFileByPath(path);
		if (!file) throw new Error(`No team note at ${path}`);
		const to = renamedTeamPath(path, name, (p) => vault.getAbstractFileByPath(p) !== null);
		if (to !== path) await fileManager.renameFile(file, to);
	}

	async deleteTeam(path: string): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`No team note at ${path}`);
		await this.app.fileManager.trashFile(file);
	}

	async createTeam(folderSetting: string, generation: number, pokemonName: string | null): Promise<string> {
		const { vault, fileManager } = this.app;
		const folder = teamFolderPath(folderSetting);
		if (folder !== "" && !vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
		const file = await vault.create(newTeamPath(folder, (path) => vault.getAbstractFileByPath(path) !== null), "");
		try {
			await fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
				startTeam(frontmatter, generation);
				if (pokemonName !== null) appendTeamMember(frontmatter, pokemonName);
			});
		} catch (error) {
			// An empty note that isn't a team would only take the name "New team"
			// from the next try. It was made a moment ago and holds nothing; trashed
			// the user's way (Files and links setting), as the lint rule asks.
			await fileManager.trashFile(file);
			throw error;
		}
		// Until then a screen opened on it would say "no longer a team".
		await this.indexed(file, () => this.read(file) !== null);
		return file.path;
	}

	// Resolves once `ready` holds for what metadataCache has of `file`, or
	// after INDEX_TIMEOUT_MS.
	private indexed(file: TFile, ready: () => boolean): Promise<void> {
		if (ready()) return Promise.resolve();
		const { metadataCache } = this.app;
		return new Promise((resolve) => {
			const done = () => {
				metadataCache.offref(ref);
				window.clearTimeout(timer);
				resolve();
			};
			const ref = metadataCache.on("changed", (changed) => {
				if (changed.path === file.path && ready()) done();
			});
			const timer = window.setTimeout(done, INDEX_TIMEOUT_MS);
		});
	}

	// Through processFrontMatter, which hands over the note's frontmatter to
	// change in place: the note body is never touched.
	async edit<T>(path: string, change: (frontmatter: Record<string, unknown>) => T): Promise<T> {
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`No team note at ${path}`);
		const results: T[] = [];
		let changed = false;
		await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
			const before = JSON.stringify(frontmatter);
			results.push(change(frontmatter));
			changed = JSON.stringify(frontmatter) !== before;
			if (changed) this.written.set(file, teamContent(file, frontmatter));
		});
		// The last state written, not this edit's own: a later edit may be
		// indexed first, and its state holds this one's change too.
		if (changed) {
			await this.indexed(file, () => teamContent(file, this.app.metadataCache.getFileCache(file)?.frontmatter) === this.written.get(file));
		}
		return results[results.length - 1];
	}
}

// A note's team as text to compare, less its path and name: a rename while an
// edit is being indexed changes neither side.
function teamContent(file: TFile, frontmatter: unknown): string {
	const team = readTeamNote({ path: file.path, basename: file.basename, folder: "" }, frontmatter);
	return JSON.stringify(team && [team.generation, team.game, team.members, team.warnings]);
}
