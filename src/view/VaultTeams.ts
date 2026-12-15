import { type App, debounce, type EventRef, type TFile } from "obsidian";
import { readTeamNote, setTeamGeneration, type TeamNote } from "../utils/teamNote";

// Where the Team screen gets its Teams (CONTEXT.md): every note whose
// frontmatter says `pokedex: team`, in any folder, read from metadataCache.
// The reading and writing rules are utils/teamNote.ts's; this is only the
// vault side, so the screen takes the TeamSource port and nothing here is
// tested without Obsidian (checked live, docs/live-verification.md).
export interface TeamSource {
	list(): TeamNote[];
	// Calls back after a note changes, is deleted or renamed, debounced (the
	// cache's "changed" fires per keystroke). Returns the unsubscribe.
	subscribe(listener: () => void): () => void;
	// Writes `generation` and nothing else.
	setGeneration(path: string, generation: number): Promise<void>;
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
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`No team note at ${path}`);
		await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
			setTeamGeneration(frontmatter, generation);
		});
	}
}
