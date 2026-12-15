import { type App, debounce, type EventRef, type TFile } from "obsidian";
import type { TeamPathStatus } from "./DetailNavigationState";
import {
	addTeamMemberMove,
	appendTeamMember,
	newTeamPath,
	readTeamNote,
	removeTeamMemberMove,
	replaceTeamMember,
	replaceTeamMemberMove,
	setTeamGame,
	setTeamMemberAbility,
	setTeamMemberItem,
	setTeamGeneration,
	startTeam,
	type TeamNote,
	teamFolderPath,
} from "../utils/teamNote";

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
	// Writes `generation`, and removes `game` (setTeamGeneration).
	setGeneration(path: string, generation: number): Promise<void>;
	// Writes `game` and nothing else.
	setGame(path: string, game: string): Promise<void>;
	// Removes one copy of `move` from the member in `slot`, rejecting when that
	// slot no longer holds `expected` or the move (removeTeamMemberMove).
	removeMove(path: string, slot: number, expected: string, move: string): Promise<void>;
	// Adds `move` to the member in `slot`, up to four, rejecting as
	// addTeamMemberMove throws (slot changed, four moves, already has it).
	addMove(path: string, slot: number, expected: string, move: string): Promise<void>;
	// Puts `to` in place of `from` on the member in `slot`
	// (replaceTeamMemberMove).
	replaceMove(path: string, slot: number, expected: string, from: string, to: string): Promise<void>;
	// Sets the member in `slot`'s ability, or removes it (null), rejecting
	// when that slot no longer holds `expected` (setTeamMemberAbility).
	setAbility(path: string, slot: number, expected: string, ability: string | null): Promise<void>;
	// Sets the member in `slot`'s held item, or removes it (null), rejecting
	// when that slot no longer holds `expected` (setTeamMemberItem).
	setItem(path: string, slot: number, expected: string, item: string | null): Promise<void>;
	// Appends a canonical PokeAPI name to `members`, touching nothing else.
	addMember(path: string, pokemonName: string): Promise<void>;
	// Rewrites the member in `slot` to a canonical PokeAPI name in place,
	// rejecting when that slot no longer holds `expected` (replaceTeamMember).
	replaceMember(path: string, slot: number, expected: string, pokemonName: string): Promise<void>;
	// Creates "New team" (numbered on a collision) in the Team folder setting's
	// folder, made if missing, at `generation` with `pokemonName` as its one
	// member. Resolves the new note's path.
	createTeam(folderSetting: string, generation: number, pokemonName: string): Promise<string>;
}

const CHANGE_DEBOUNCE_MS = 300;

export class VaultTeams implements TeamSource {
	constructor(private app: App) {}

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

	async setGeneration(path: string, generation: number): Promise<void> {
		await this.change(path, (frontmatter) => setTeamGeneration(frontmatter, generation));
	}

	async setGame(path: string, game: string): Promise<void> {
		await this.change(path, (frontmatter) => setTeamGame(frontmatter, game));
	}

	async removeMove(path: string, slot: number, expected: string, move: string): Promise<void> {
		await this.change(path, (frontmatter) => removeTeamMemberMove(frontmatter, slot, expected, move));
	}

	async addMove(path: string, slot: number, expected: string, move: string): Promise<void> {
		await this.change(path, (frontmatter) => addTeamMemberMove(frontmatter, slot, expected, move));
	}

	async replaceMove(path: string, slot: number, expected: string, from: string, to: string): Promise<void> {
		await this.change(path, (frontmatter) => replaceTeamMemberMove(frontmatter, slot, expected, from, to));
	}

	async setAbility(path: string, slot: number, expected: string, ability: string | null): Promise<void> {
		await this.change(path, (frontmatter) => setTeamMemberAbility(frontmatter, slot, expected, ability));
	}

	async setItem(path: string, slot: number, expected: string, item: string | null): Promise<void> {
		await this.change(path, (frontmatter) => setTeamMemberItem(frontmatter, slot, expected, item));
	}

	async addMember(path: string, pokemonName: string): Promise<void> {
		await this.change(path, (frontmatter) => appendTeamMember(frontmatter, pokemonName));
	}

	async replaceMember(path: string, slot: number, expected: string, pokemonName: string): Promise<void> {
		await this.change(path, (frontmatter) => replaceTeamMember(frontmatter, slot, expected, pokemonName));
	}

	async createTeam(folderSetting: string, generation: number, pokemonName: string): Promise<string> {
		const { vault, fileManager } = this.app;
		const folder = teamFolderPath(folderSetting);
		if (folder !== "" && !vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
		const file = await vault.create(newTeamPath(folder, (path) => vault.getAbstractFileByPath(path) !== null), "");
		try {
			await fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
				startTeam(frontmatter, generation);
				appendTeamMember(frontmatter, pokemonName);
			});
		} catch (error) {
			// An empty note that isn't a team would only take the name "New team"
			// from the next try. It was made a moment ago and holds nothing; trashed
			// the user's way (Files and links setting), as the lint rule asks.
			await fileManager.trashFile(file);
			throw error;
		}
		return file.path;
	}

	// Every write goes through processFrontMatter, which hands over the note's
	// frontmatter to change in place: the note body is never touched.
	private async change(path: string, apply: (frontmatter: Record<string, unknown>) => void): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`No team note at ${path}`);
		await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => apply(frontmatter));
	}
}
