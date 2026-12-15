import { GENERATIONS } from "../data/constants";

// A Team (CONTEXT.md) as its note's frontmatter says it, read the way
// metadataCache hands frontmatter over: lenient on read (`pokedex: Team`,
// " Pikachu "), and never tidying the note. Writing goes through
// setTeamGeneration and its later siblings, each touching one key only. DOM-
// and Obsidian-free, so the whole reading is tested from frontmatter objects.

// A team's size by convention: more members are kept, and warned about.
export const TEAM_SIZE = 6;

export type TeamWarning =
	| { kind: "over-size"; count: number }
	// `entry` is the 1-based place in the note's `members` list, so the user
	// can find the line; a skipped entry takes no slot on the team.
	| { kind: "skipped-entry"; entry: number; reason: "empty" | "not-a-name" }
	| { kind: "members-not-a-list" }
	// The value as written, quoted in the warning. A missing generation is no
	// warning here: the Team screen shows its "Set generation" dropdown instead.
	| { kind: "invalid-generation"; raw: unknown };

export interface TeamNote {
	// Teams are keyed by path; two teams may share a name in different folders.
	path: string;
	// The file name, without the extension.
	name: string;
	// The parent folder's own name ("" at the vault root), which labelTeams
	// adds after a name two teams share.
	folder: string;
	// null when missing or invalid: never guessed, and never Active Gen.
	generation: number | null;
	// PokeAPI pokemon names, trimmed and lower-cased, in slot order, duplicates
	// kept.
	members: string[];
	warnings: TeamWarning[];
}

export interface TeamFile {
	path: string;
	basename: string;
	folder: string;
}

const GENERATION_IDS: ReadonlySet<number> = new Set(GENERATIONS.map((g) => g.id));

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A team's name from its note's path, as TFile.basename gives it, for a path
// whose file may be gone (a deleted team, a Notice after a write).
export function teamNameFromPath(path: string): string {
	return (path.split("/").pop() ?? path).replace(/\.md$/, "");
}

export function isTeamFrontmatter(frontmatter: unknown): boolean {
	if (!isRecord(frontmatter)) return false;
	const { pokedex } = frontmatter;
	return typeof pokedex === "string" && pokedex.trim().toLowerCase() === "team";
}

// A whole number naming a supported generation, written as a number or as a
// numeric string (`generation: "4"`); anything else is invalid.
function readGeneration(raw: unknown): number | null {
	const value = typeof raw === "string" && /^\s*\d+\s*$/.test(raw) ? Number(raw) : raw;
	return typeof value === "number" && GENERATION_IDS.has(value) ? value : null;
}

// A member is a bare name or a map whose `name` is one (ability, item and
// moves are read by later tickets).
function readMemberName(entry: unknown): { name: string } | { skip: "empty" | "not-a-name" } {
	if (entry === null || entry === undefined) return { skip: "empty" };
	const raw = isRecord(entry) ? entry.name : entry;
	if (typeof raw !== "string") return { skip: "not-a-name" };
	const name = raw.trim().toLowerCase();
	return name === "" ? { skip: "empty" } : { name };
}

export function readTeamNote(file: TeamFile, frontmatter: unknown): TeamNote | null {
	if (!isTeamFrontmatter(frontmatter)) return null;
	const fm = frontmatter as Record<string, unknown>;
	const warnings: TeamWarning[] = [];

	const generation = readGeneration(fm.generation);
	if (generation === null && fm.generation !== undefined && fm.generation !== null) {
		warnings.push({ kind: "invalid-generation", raw: fm.generation });
	}

	const members: string[] = [];
	if (Array.isArray(fm.members)) {
		fm.members.forEach((entry: unknown, i) => {
			const read = readMemberName(entry);
			if ("skip" in read) warnings.push({ kind: "skipped-entry", entry: i + 1, reason: read.skip });
			else members.push(read.name);
		});
	} else if (fm.members !== undefined && fm.members !== null) {
		warnings.push({ kind: "members-not-a-list" });
	}
	if (members.length > TEAM_SIZE) warnings.unshift({ kind: "over-size", count: members.length });

	return { path: file.path, name: file.basename, folder: file.folder, generation, members, warnings };
}

// A string value keeps its quotes, so `generation: "one"` reads as written.
function quoteValue(raw: unknown): string {
	return typeof raw === "number" || typeof raw === "boolean" ? String(raw) : JSON.stringify(raw);
}

export function describeTeamWarning(warning: TeamWarning): string {
	switch (warning.kind) {
		case "over-size":
			return `${warning.count} of ${TEAM_SIZE} members`;
		case "skipped-entry":
			return `Entry ${warning.entry} skipped: ${warning.reason === "empty" ? "it's empty" : "it isn't a name"}`;
		case "members-not-a-list":
			return "members isn't a list";
		case "invalid-generation":
			return `generation: ${quoteValue(warning.raw)} isn't a generation`;
	}
}

// For fileManager.processFrontMatter, which hands over the note's frontmatter
// to change in place and writes it back: only `generation` changes.
export function setTeamGeneration(frontmatter: Record<string, unknown>, generation: number): void {
	frontmatter.generation = generation;
}

// Adds a member at the end of `members` and changes nothing else: every
// entry already there stays as written (a hand-written " Pikachu " is not
// tidied), and a duplicate takes a slot of its own. `name` is a canonical
// PokeAPI name (the browse row's pokemonName), the only spelling this writes.
// A missing or empty list is started; a value that isn't a list is the user's,
// so this throws rather than replace it (readTeamNote warns about it).
export function appendTeamMember(frontmatter: Record<string, unknown>, name: string): void {
	const current = frontmatter.members;
	if (current === undefined || current === null) frontmatter.members = [name];
	else if (Array.isArray(current)) frontmatter.members = [...(current as unknown[]), name];
	else throw new Error(describeTeamWarning({ kind: "members-not-a-list" }));
}

// Replaces the member in `slot` (0-based, counted as readTeamNote counts
// them: a skipped entry takes no slot) with `name`, a canonical PokeAPI name,
// in place: every other entry stays as written and in order, and a map entry
// keeps its other keys (ability, item, moves), only `name` changing.
// `expected` is the member the card showed: the note may have changed since,
// and a write must never land on a different Pokémon, so this throws (and
// changes nothing) when that slot no longer holds it.
export function replaceTeamMember(frontmatter: Record<string, unknown>, slot: number, expected: string, name: string): void {
	const current = frontmatter.members;
	if (!Array.isArray(current)) throw new Error(describeTeamWarning({ kind: "members-not-a-list" }));
	const entries = current as unknown[];
	let seen = -1;
	const index = entries.findIndex((entry) => !("skip" in readMemberName(entry)) && ++seen === slot);
	const read = index === -1 ? null : readMemberName(entries[index]);
	if (read === null || !("name" in read) || read.name !== expected) {
		throw new Error(`slot ${slot + 1} has changed since it was shown`);
	}
	const entry = entries[index];
	frontmatter.members = entries.map((e, i) => (i !== index ? e : isRecord(entry) ? { ...entry, name } : name));
}

// The "Team folder" setting as a vault path: lenient like the rest of the
// note's reading, so "Pokédex teams/" and "/Pokédex teams" name one folder.
// "" is the vault root.
export function teamFolderPath(setting: string): string {
	return setting.trim().split("/").filter((part) => part !== "").join("/");
}

const NEW_TEAM_NAME = "New team";

// Where a new team note goes: "New team", then "New team 1", "New team 2", …
// on a collision, so creating one never fails on a name. `exists` is the
// vault's own lookup.
export function newTeamPath(folderSetting: string, exists: (path: string) => boolean): string {
	const folder = teamFolderPath(folderSetting);
	const pathFor = (n: number) => `${folder === "" ? "" : `${folder}/`}${NEW_TEAM_NAME}${n === 0 ? "" : ` ${n}`}.md`;
	let n = 0;
	while (exists(pathFor(n))) n++;
	return pathFor(n);
}

// A new team's frontmatter, for processFrontMatter on the just-created note:
// `generation` is the Active Gen at creation, and stays put after (the
// team's own from then on). Members are added after, by appendTeamMember.
export function startTeam(frontmatter: Record<string, unknown>, generation: number): void {
	frontmatter.pokedex = "team";
	frontmatter.generation = generation;
	frontmatter.members = [];
}

export interface LabelledTeam {
	team: TeamNote;
	// The name, with " · <folder>" after a name two teams share (a team at the
	// vault root keeps its bare name).
	label: string;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function labelTeams(teams: readonly TeamNote[]): LabelledTeam[] {
	const counts = new Map<string, number>();
	for (const t of teams) counts.set(t.name.toLowerCase(), (counts.get(t.name.toLowerCase()) ?? 0) + 1);
	return teams
		.map((team) => ({
			team,
			label: (counts.get(team.name.toLowerCase()) ?? 0) > 1 && team.folder !== "" ? `${team.name} · ${team.folder}` : team.name,
		}))
		.sort((a, b) => collator.compare(a.label, b.label) || collator.compare(a.team.path, b.team.path));
}
