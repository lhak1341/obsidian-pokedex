import { GENERATIONS, MOVE_VERSION_TABS_BY_GEN } from "../data/constants";
import { hasHeldItems } from "../data/holdableItems";
import { moveKey } from "../data/moveNames";
import { writtenSlug } from "../data/nameTable";

// A Team (CONTEXT.md) as its note's frontmatter says it, read the way
// metadataCache hands frontmatter over: lenient on read (`pokedex: Team`,
// " Pikachu "), and never tidying the note. Writing goes through
// setTeamGeneration and its later siblings, each touching one key only. DOM-
// and Obsidian-free, so the whole reading is tested from frontmatter objects.

// A team's size by convention: more members are kept, and warned about.
export const TEAM_SIZE = 6;
// A member's move slots, by the same convention.
export const MOVE_SLOTS = 4;

export type TeamWarning =
	| { kind: "over-size"; count: number }
	// `entry` is the 1-based place in the note's `members` list, so the user
	// can find the line; a skipped entry takes no slot on the team.
	| { kind: "skipped-entry"; entry: number; reason: "empty" | "not-a-name" }
	| { kind: "members-not-a-list" }
	// The value as written, quoted in the warning. A missing generation is no
	// warning here: the Team screen shows its "Set generation" dropdown instead.
	| { kind: "invalid-generation"; raw: unknown }
	// A `game` that isn't one of the team's generation's games (another
	// generation's, a typo, not text), quoted as written. The generation's
	// first game stands in (teamGame).
	| { kind: "foreign-game"; raw: unknown; generation: number }
	// Within the map entry at `entry` (1-based, as skipped-entry).
	| { kind: "skipped-move"; entry: number; move: number; reason: "empty" | "not-a-name" }
	| { kind: "moves-not-a-list"; entry: number }
	| { kind: "too-many-moves"; name: string; count: number }
	// An ability written on a member of a team whose generation had none
	// (Gens 1-2): kept, and ignored by the analysis.
	| { kind: "ability-ignored"; name: string; ability: string; generation: number }
	// An item written on a member of a Gen 1 team, which had no held items:
	// kept, and ignored.
	| { kind: "item-ignored"; name: string; item: string; generation: number };

// One member as the note writes it: a bare name, or a map
// `{ name, ability?, item?, moves? }` once one of the three is set. Every
// value is a PokeAPI name, trimmed and lower-cased; null or [] when not set.
// The item is shown and checked, never analysed (TEAM_ANALYSIS_FOOTNOTE).
export interface TeamMember {
	name: string;
	ability: string | null;
	item: string | null;
	moves: string[];
}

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
	// The `game` written (a version group, trimmed and lower-cased), or null
	// when missing or not text. Read it through teamGame, which checks it
	// against the generation.
	game: string | null;
	// In slot order, duplicates kept.
	members: TeamMember[];
	warnings: TeamWarning[];
}

export interface TeamFile {
	path: string;
	basename: string;
	folder: string;
}

// The first generation with abilities: an ability on an earlier team's
// member is kept, warned about and ignored.
const ABILITIES_FROM_GEN = 3;

// Whether a team of `generation` has abilities; false without one.
export function hasAbilities(generation: number | null): boolean {
	return generation !== null && generation >= ABILITIES_FROM_GEN;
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

// A member is a bare name or a map whose `name` is one.
function readMemberName(entry: unknown): { name: string } | { skip: "empty" | "not-a-name" } {
	if (entry === null || entry === undefined) return { skip: "empty" };
	const raw = isRecord(entry) ? entry.name : entry;
	if (typeof raw !== "string") return { skip: "not-a-name" };
	const name = raw.trim().toLowerCase();
	return name === "" ? { skip: "empty" } : { name };
}

function readName(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	const name = raw.trim().toLowerCase();
	return name === "" ? null : name;
}

// An ability, item or move as the PokeAPI name it means, written the way
// the game prints it ("Thunder Punch", "King's Shield") or as PokeAPI names
// it: PokeAPI names have no spaces and no punctuation but hyphens, and one
// with either never loads, and is never found in a learnset or ability list.
// Names PokeAPI spells differently (Vise Grip is vice-grip) still miss here:
// a move or ability is matched by its names table (isMove, teamAnalysis).
function readSlug(raw: unknown): string | null {
	const name = readName(raw);
	const slug = name === null ? "" : writtenSlug(name);
	return slug === "" ? null : slug;
}

// The rest of a member, past its name: a bare name sets nothing.
function readMember(name: string, entry: unknown, entryNumber: number, warnings: TeamWarning[]): TeamMember {
	const member: TeamMember = { name, ability: null, item: null, moves: [] };
	if (!isRecord(entry)) return member;
	// Written the way the game prints it ("Thick Fat") or as PokeAPI names it.
	member.ability = readSlug(entry.ability);
	member.item = readSlug(entry.item);
	if (Array.isArray(entry.moves)) {
		(entry.moves as unknown[]).forEach((raw, i) => {
			const move = readSlug(raw);
			if (move !== null) member.moves.push(move);
			else {
				const reason = typeof raw === "string" || raw === null || raw === undefined ? "empty" : "not-a-name";
				warnings.push({ kind: "skipped-move", entry: entryNumber, move: i + 1, reason });
			}
		});
	} else if (entry.moves !== undefined && entry.moves !== null) {
		warnings.push({ kind: "moves-not-a-list", entry: entryNumber });
	}
	if (member.moves.length > MOVE_SLOTS) warnings.push({ kind: "too-many-moves", name, count: member.moves.length });
	return member;
}

// The games a team of `generation` can name: its move tabs (MoveBrowser's
// per-game switcher), first one first. None for Gens 1-2, whose learnsets the
// plugin doesn't keep.
export function teamGames(generation: number): readonly { key: string; label: string }[] {
	return MOVE_VERSION_TABS_BY_GEN[generation] ?? [];
}

export function isTeamGame(generation: number, game: string | null): boolean {
	return teamGames(generation).some((g) => g.key === game);
}

// What dates a Gen 1-2 team's move values, having no game to pick: its
// generation's first release (resolveMoveForGame reads any version group in
// VERSION_GROUP_RELEASE_ORDER).
const FIRST_RELEASE_BY_GEN: Readonly<Record<number, string>> = { 1: "red-blue", 2: "gold-silver" };

// The game a team's moves are judged in (CONTEXT.md "Team"): the one it
// names when that is one of its generation's, else its generation's first.
// null without a generation.
export function teamGame(team: Pick<TeamNote, "generation" | "game">): string | null {
	if (team.generation === null) return null;
	const games = teamGames(team.generation);
	if (isTeamGame(team.generation, team.game)) return team.game;
	return games[0]?.key ?? FIRST_RELEASE_BY_GEN[team.generation] ?? null;
}

export function readTeamNote(file: TeamFile, frontmatter: unknown): TeamNote | null {
	if (!isTeamFrontmatter(frontmatter)) return null;
	const fm = frontmatter as Record<string, unknown>;
	const warnings: TeamWarning[] = [];

	const generation = readGeneration(fm.generation);
	if (generation === null && fm.generation !== undefined && fm.generation !== null) {
		warnings.push({ kind: "invalid-generation", raw: fm.generation });
	}

	const game = readName(fm.game);
	if (generation !== null && fm.game !== undefined && fm.game !== null && !isTeamGame(generation, game)) {
		warnings.push({ kind: "foreign-game", raw: fm.game, generation });
	}

	const members: TeamMember[] = [];
	if (Array.isArray(fm.members)) {
		fm.members.forEach((entry: unknown, i) => {
			const read = readMemberName(entry);
			if ("skip" in read) warnings.push({ kind: "skipped-entry", entry: i + 1, reason: read.skip });
			else members.push(readMember(read.name, entry, i + 1, warnings));
		});
	} else if (fm.members !== undefined && fm.members !== null) {
		warnings.push({ kind: "members-not-a-list" });
	}
	if (generation !== null && !hasAbilities(generation)) {
		for (const m of members) {
			if (m.ability !== null) warnings.push({ kind: "ability-ignored", name: m.name, ability: m.ability, generation });
		}
	}
	if (generation !== null && !hasHeldItems(generation)) {
		for (const m of members) {
			if (m.item !== null) warnings.push({ kind: "item-ignored", name: m.name, item: m.item, generation });
		}
	}
	if (members.length > TEAM_SIZE) warnings.unshift({ kind: "over-size", count: members.length });

	return { path: file.path, name: file.basename, folder: file.folder, generation, game, members, warnings };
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
		case "foreign-game":
			return teamGames(warning.generation).length === 0
				? `game: ${quoteValue(warning.raw)} is ignored: a Gen ${warning.generation} team has no game to pick`
				: `game: ${quoteValue(warning.raw)} isn't a Gen ${warning.generation} game`;
		case "skipped-move":
			return `Entry ${warning.entry}, move ${warning.move} skipped: ${warning.reason === "empty" ? "it's empty" : "it isn't a name"}`;
		case "moves-not-a-list":
			return `Entry ${warning.entry}: moves isn't a list`;
		case "too-many-moves":
			return `${warning.name} has ${warning.count} of ${MOVE_SLOTS} moves`;
		case "ability-ignored":
			return `${warning.name}'s ability ${warning.ability} is ignored: Gen ${warning.generation} has no abilities`;
		case "item-ignored":
			return `${warning.name}'s item ${warning.item} is ignored: Gen ${warning.generation} has no held items`;
	}
}

// For fileManager.processFrontMatter, which hands over the note's frontmatter
// to change in place and writes it back: `generation` changes, and `game`
// goes, since a game belongs to one generation (the new one's first stands
// in, teamGame).
export function setTeamGeneration(frontmatter: Record<string, unknown>, generation: number): void {
	frontmatter.generation = generation;
	delete frontmatter.game;
}

// `game` and nothing else: a version group from teamGames.
export function setTeamGame(frontmatter: Record<string, unknown>, game: string): void {
	frontmatter.game = game;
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
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	const entry = entries[index];
	frontmatter.members = entries.map((e, i) => (i !== index ? e : isRecord(entry) ? { ...entry, name } : name));
}

// The entry index of `slot` (counted as readTeamNote counts), checked to
// still hold `expected`, as replaceTeamMember checks it.
function slotEntry(frontmatter: Record<string, unknown>, slot: number, expected: string): { entries: unknown[]; index: number } {
	const current = frontmatter.members;
	if (!Array.isArray(current)) throw new Error(describeTeamWarning({ kind: "members-not-a-list" }));
	const entries = current as unknown[];
	let seen = -1;
	const index = entries.findIndex((entry) => !("skip" in readMemberName(entry)) && ++seen === slot);
	const read = index === -1 ? null : readMemberName(entries[index]);
	if (read === null || !("name" in read) || read.name !== expected) {
		throw new Error(`slot ${slot + 1} has changed since it was shown`);
	}
	return { entries, index };
}

// A member taken out of the note: its entry as written (a bare name or a map,
// unknown keys included) and where it stood, so an Undo puts back exactly what
// was there.
export interface RemovedMember {
	index: number;
	entry: unknown;
}

// Takes the member in `slot` out of `members`, every other entry staying as
// written and in order. Returns what restoreTeamMember needs to undo it.
// Throws, changing nothing, when the slot no longer holds `expected`.
export function removeTeamMember(frontmatter: Record<string, unknown>, slot: number, expected: string): RemovedMember {
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	frontmatter.members = entries.filter((_, i) => i !== index);
	return { index, entry: entries[index] };
}

// Puts a removed member back where it stood, or at the end when the list has
// since got shorter. Never replaces anything, so it can't undo a later change.
export function restoreTeamMember(frontmatter: Record<string, unknown>, removed: RemovedMember): void {
	const current = frontmatter.members ?? [];
	if (!Array.isArray(current)) throw new Error(describeTeamWarning({ kind: "members-not-a-list" }));
	const entries = current as unknown[];
	frontmatter.members = [...entries.slice(0, removed.index), removed.entry, ...entries.slice(removed.index)];
}

// Puts `name`, a canonical PokeAPI name, in `slot` as a fresh member: unlike
// replaceTeamMember (the same Pokémon at another stage) the old one's ability,
// item and moves go with it. Returns what unswapTeamMember needs to undo it.
// Throws, changing nothing, when the slot no longer holds `expected`.
export function swapTeamMember(frontmatter: Record<string, unknown>, slot: number, expected: string, name: string): RemovedMember {
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	frontmatter.members = entries.map((entry, i) => (i === index ? name : entry));
	return { index, entry: entries[index] };
}

// Undoes swapTeamMember: the old entry back as written, over `name`. Throws,
// changing nothing, when that place no longer holds the untouched newcomer, so
// moves given to it since are never lost.
export function unswapTeamMember(frontmatter: Record<string, unknown>, removed: RemovedMember, name: string): void {
	const current = frontmatter.members;
	if (!Array.isArray(current) || (current as unknown[])[removed.index] !== name) throw new Error("the team has changed since");
	frontmatter.members = (current as unknown[]).map((entry, i) => (i === removed.index ? removed.entry : entry));
}

const isSet = (value: unknown) => value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0);

const MEMBER_KEYS: ReadonlySet<string> = new Set(["ability", "item", "moves"]);

// A member's map as written back: a bare name once nothing past the name is
// set. Only the member's own keys are dropped when unset; a key the plugin
// doesn't know (a nickname) is the user's, kept whatever it holds, and keeps
// the map.
function canonicalEntry(map: Record<string, unknown>): unknown {
	const kept = Object.fromEntries(Object.entries(map).filter(([key, value]) => !MEMBER_KEYS.has(key) || isSet(value)));
	return Object.keys(kept).length === 1 ? kept.name : kept;
}

// Removes one copy of `move` (found as isMove finds it) from the member in
// `slot`, every other entry, move and key staying as written. Throws, changing
// nothing, when the slot no longer holds `expected` or that move.
export function removeTeamMemberMove(frontmatter: Record<string, unknown>, slot: number, expected: string, move: string): void {
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	const entry = entries[index];
	const moves = isRecord(entry) && Array.isArray(entry.moves) ? (entry.moves as unknown[]) : [];
	const at = moves.findIndex((raw) => isMove(raw, move));
	if (!isRecord(entry) || at === -1) throw new Error(`${expected} no longer has ${move}`);
	const next = canonicalEntry({ ...entry, moves: moves.filter((_, i) => i !== at) });
	frontmatter.members = entries.map((e, i) => (i === index ? next : e));
}

// Sets the member in `slot`'s `ability` (a canonical PokeAPI ability name),
// or removes it (null), every other entry and key staying as written: a bare
// name becomes a map, and a map left with nothing past its name is written
// as a bare name again. Throws, changing nothing, when the slot no longer
// holds `expected`.
export function setTeamMemberAbility(frontmatter: Record<string, unknown>, slot: number, expected: string, ability: string | null): void {
	setMemberValue(frontmatter, slot, expected, "ability", ability);
}

// Sets the member in `slot`'s held `item` (a canonical PokeAPI item name), or
// removes it (null), as setTeamMemberAbility sets an ability.
export function setTeamMemberItem(frontmatter: Record<string, unknown>, slot: number, expected: string, item: string | null): void {
	setMemberValue(frontmatter, slot, expected, "item", item);
}

function setMemberValue(frontmatter: Record<string, unknown>, slot: number, expected: string, key: "ability" | "item", value: string | null): void {
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	const entry = entries[index];
	const next = canonicalEntry(isRecord(entry) ? { ...entry, [key]: value } : { name: entry, [key]: value });
	frontmatter.members = entries.map((e, i) => (i === index ? next : e));
}

// The member's moves as written, for a write that keeps them: [] for a bare
// name or a map without moves. Moves that aren't a list are the user's, so
// this throws rather than replace them (readTeamNote warns about them).
function writtenMoves(entry: unknown, index: number): unknown[] {
	if (!isRecord(entry) || entry.moves === undefined || entry.moves === null) return [];
	if (!Array.isArray(entry.moves)) throw new Error(describeTeamWarning({ kind: "moves-not-a-list", entry: index + 1 }));
	return entry.moves as unknown[];
}

// The entry with `moves` set: a bare name becomes a map whose `name` is the
// entry as written (never tidied), a map keeps its other keys.
function withMoves(entry: unknown, moves: unknown[]): Record<string, unknown> {
	return isRecord(entry) ? { ...entry, moves } : { name: entry, moves };
}

// Whether an entry as written is `move` (a PokeAPI name, or a move as read):
// both sides compared by their match in the move names table, so "Thunder
// Bolt" is `thunderbolt`; an entry matching no move compares by its slug as
// read (trimmed, any case, spaces as hyphens), so an unknown one can still be
// replaced or removed.
function isMove(raw: unknown, move: string): boolean {
	const slug = readSlug(raw);
	return slug !== null && moveKey(slug) === moveKey(move);
}

function hasMove(moves: readonly unknown[], move: string): boolean {
	return moves.some((raw) => isMove(raw, move));
}

// Adds `move` (a canonical PokeAPI move name) at the end of the member in
// `slot`'s moves, the move picker's tap: up to MOVE_SLOTS, counted as
// readTeamNote counts them (an empty entry isn't one). Throws, changing
// nothing, when the slot no longer holds `expected`, the member already has
// four moves or this one, or its moves aren't a list.
export function addTeamMemberMove(frontmatter: Record<string, unknown>, slot: number, expected: string, move: string): void {
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	const entry = entries[index];
	const moves = writtenMoves(entry, index);
	const count = moves.filter((raw) => readSlug(raw) !== null).length;
	if (count >= MOVE_SLOTS) throw new Error(`${expected} already has ${MOVE_SLOTS} moves`);
	if (hasMove(moves, move)) throw new Error(`${expected} already has ${move}`);
	frontmatter.members = entries.map((e, i) => (i === index ? withMoves(entry, [...moves, move]) : e));
}

// Puts `to` (a canonical PokeAPI move name) in place of one copy of `from`
// (found as isMove finds it) in the member in `slot`, every other move and
// key staying as written; no cap, so a hand-written fifth move can be
// replaced too. Throws, changing nothing, when the slot no longer holds
// `expected` or `from`, or already has `to`.
export function replaceTeamMemberMove(frontmatter: Record<string, unknown>, slot: number, expected: string, from: string, to: string): void {
	const { entries, index } = slotEntry(frontmatter, slot, expected);
	const entry = entries[index];
	const moves = writtenMoves(entry, index);
	const at = moves.findIndex((raw) => isMove(raw, from));
	if (at === -1) throw new Error(`${expected} no longer has ${from}`);
	if (hasMove(moves, to)) throw new Error(`${expected} already has ${to}`);
	frontmatter.members = entries.map((e, i) => (i === index ? withMoves(entry, moves.map((m, j) => (j === at ? to : m))) : e));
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

// What Obsidian refuses in a note's name, or what breaks a [[link]] to it.
const FORBIDDEN_IN_NAME = /[\\/:*?"<>|#^[\]]/;

// Where a team's note goes when the team is renamed: same folder, new name.
// `path` itself when the name didn't change. Throws with a message for the
// user on a name a note can't have, or one that folder already uses.
export function renamedTeamPath(path: string, name: string, exists: (path: string) => boolean): string {
	const next = name.trim();
	if (next === "") throw new Error("a team needs a name");
	const forbidden = FORBIDDEN_IN_NAME.exec(next);
	if (forbidden) throw new Error(`a note's name can't contain ${forbidden[0]}`);
	if (next.startsWith(".")) throw new Error("a note's name can't start with a dot");
	const to = `${path.slice(0, path.lastIndexOf("/") + 1)}${next}.md`;
	if (to !== path && exists(to)) throw new Error(`${next} already exists in that folder`);
	return to;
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
