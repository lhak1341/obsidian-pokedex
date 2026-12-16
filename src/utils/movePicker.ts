import { FIRST_CATEGORY_GEN, TYPE_NAMES } from "../data/constants";
import type { MoveDetail, MoveEntry } from "../data/types";
import { pickRemembered } from "./generationFallback";
import { resolveMoveForGame, type MoveForGame } from "./moveForGame";
import { MOVE_METHOD_TABS, type MoveTab } from "./moveRows";

// A Team member's move picker: the detail screen's move table (MoveBrowser,
// resolveMoveView) for the team's game, with a search across every learn-method
// tab and a type filter. Only the team's game's learnsets are offered, the
// member's and its pre-evolutions', so every row is a move it can know there;
// no Generation fallback, which would offer another game's moves.

// `moveIndex` drives the row shading, as in MoveRow. A "method" row heads a
// section's matches while a tabbed picker searches.
export type MovePickerMoveRow = { kind: "move"; move: MoveEntry; moveIndex: number; shown: MoveForGame | null; taken: boolean };
export type MovePickerRow = MovePickerMoveRow | { kind: "method"; key: string; label: string };

// A pre-evolution's learnset, every game the cache keeps (CONTEXT.md
// "Pre-evolution move"), first stage first.
export interface PreEvolutionLearnset {
	id: number;
	// Its name as text ("Staryu"): the section is "As Staryu".
	label: string;
	learnset: readonly MoveEntry[];
}

// One section's matches: a learn method's moves, or the moves only a
// pre-evolution learns. A wide picker draws each as its own table.
export interface MovePickerGroup {
	key: string;
	label: string;
	// "Learned before it evolves" under a pre-evolution's heading.
	note: string | null;
	rows: MovePickerMoveRow[];
	// The Level column: when a Level-Up row is in it.
	showLevel: boolean;
	columnCount: number;
}

export interface MovePickerView {
	// The sections the team's game teaches this member anything by: its learn
	// methods, then its pre-evolutions'.
	methodTabs: MoveTab[];
	// The tab shown; null while searching or drawn as columns, which show
	// every section's matches.
	method: string | null;
	searching: boolean;
	// The types of the game's loaded moves, in type order, then the chosen
	// type when none has it (so the filter never shows a value it doesn't list).
	typeOptions: string[];
	// Moves a type filter leaves out only because their details haven't
	// loaded (or failed): their type isn't known.
	untyped: number;
	showCategory: boolean;
	// The Level column: when a Level-Up row is shown.
	showLevel: boolean;
	columnCount: number;
	// One table, for the tabbed picker: the tab's moves, or every section's
	// matches under its heading while searching.
	rows: MovePickerRow[];
	// The same matches by section, empty ones left out, for the columns.
	groups: MovePickerGroup[];
}

export interface MovePickerChoice {
	// The remembered tab; the first shown one when the game has none of it.
	method: string;
	query: string;
	type: string | null;
	// Every section side by side (a wide picker), so no tab is chosen.
	columns?: boolean;
}

// Lower-case, without spaces or hyphens, so "Thunder Punch", "thunder-punch"
// and "thunderpunch" all match the slug.
const squash = (text: string) => text.toLowerCase().replace(/[\s-]+/g, "");

interface Section {
	key: string;
	label: string;
	note: string | null;
	moves: MoveEntry[];
}

// The moves a pre-evolution's section offers: those it learns in the game
// that the member itself doesn't, each once, under the nearest stage that
// learns it (Charmeleon before Charmander); Level-Up by level first, then the
// rest by name.
function preEvolutionSections(own: ReadonlySet<string>, preEvolutionsFirstFirst: readonly PreEvolutionLearnset[], game: string): Section[] {
	const claimed = new Set(own);
	const sections: Section[] = [];
	for (const pre of [...preEvolutionsFirstFirst].reverse()) {
		const byName = new Map<string, MoveEntry>();
		for (const move of pre.learnset) {
			if (move.versionGroup !== game || claimed.has(move.name)) continue;
			const kept = byName.get(move.name);
			const better = !kept || (move.learnMethod === "level-up" && (kept.learnMethod !== "level-up" || move.levelLearnedAt < kept.levelLearnedAt));
			if (better) byName.set(move.name, move);
		}
		for (const name of byName.keys()) claimed.add(name);
		const rank = (m: MoveEntry) => (m.learnMethod === "level-up" ? 0 : 1);
		const moves = [...byName.values()].sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.levelLearnedAt - b.levelLearnedAt : a.name.localeCompare(b.name)));
		if (moves.length > 0) sections.unshift({ key: `pre-${pre.id}`, label: `As ${pre.label}`, note: "Learned before it evolves", moves });
	}
	return sections;
}

export function resolveMovePicker(
	learnset: readonly MoveEntry[],
	game: string,
	generation: number,
	choice: MovePickerChoice,
	details: ReadonlyMap<string, MoveDetail | null>,
	taken: readonly string[],
	preEvolutionLearnsets: readonly PreEvolutionLearnset[] = [],
): MovePickerView {
	const gameMoves = learnset.filter((m) => m.versionGroup === game);
	const own = new Set(gameMoves.map((m) => m.name));
	const sections: Section[] = [
		...MOVE_METHOD_TABS.map((tab) => ({ key: tab.key, label: tab.label, note: null, moves: gameMoves.filter((m) => m.learnMethod === tab.key) })),
		...preEvolutionSections(own, preEvolutionLearnsets, game),
	].filter((section) => section.moves.length > 0);
	const methodTabs: MoveTab[] = sections.map(({ key, label }) => ({ key, label }));

	const shownOf = (move: MoveEntry): MoveForGame | null => {
		const detail = details.get(move.name);
		return detail ? resolveMoveForGame(move.name, detail, game) : null;
	};
	const shownTypes = new Set(sections.flatMap((s) => s.moves.flatMap((m) => shownOf(m)?.type ?? [])));
	const typeOptions: string[] = TYPE_NAMES.filter((t) => shownTypes.has(t));
	if (choice.type !== null && !typeOptions.includes(choice.type)) typeOptions.push(choice.type);

	const query = squash(choice.query);
	const searching = query !== "";
	const columns = choice.columns === true;
	const method = searching || columns ? null : (pickRemembered(methodTabs, choice.method).selected?.key ?? null);
	const shownSections = searching || columns ? sections : sections.filter((s) => s.key === method);

	const showCategory = generation >= FIRST_CATEGORY_GEN;
	const columnsWith = (showLevel: boolean) => 5 + Number(showLevel) + Number(showCategory);
	let untyped = 0;
	let moveIndex = 0;
	const groups: MovePickerGroup[] = [];
	for (const section of shownSections) {
		const rows = section.moves.flatMap((move): MovePickerMoveRow[] => {
			if (!squash(move.name).includes(query)) return [];
			const shown = shownOf(move);
			if (choice.type !== null && shown?.type !== choice.type) {
				if (!shown) untyped++;
				return [];
			}
			return [{ kind: "move", move, moveIndex: moveIndex++, shown, taken: taken.includes(move.name) }];
		});
		if (rows.length === 0) continue;
		const showLevel = rows.some((r) => r.move.learnMethod === "level-up");
		groups.push({ key: section.key, label: section.label, note: section.note, rows, showLevel, columnCount: columnsWith(showLevel) });
	}

	const rows: MovePickerRow[] = groups.flatMap((g): MovePickerRow[] => (searching ? [{ kind: "method", key: g.key, label: g.label }, ...g.rows] : g.rows));
	const showLevel = groups.some((g) => g.showLevel);
	return {
		methodTabs,
		method,
		searching,
		typeOptions,
		untyped,
		showCategory,
		showLevel,
		columnCount: columnsWith(showLevel),
		rows,
		groups,
	};
}

// A wide picker's columns: as many as fit at `minWidth` each with `gap`
// between, never more than it has sections. One means the tabbed picker.
export const MOVE_COLUMN_MIN_WIDTH = 280;
export function movePickerColumnCount(width: number, gap: number, sections: number): number {
	const fit = Math.floor((width + gap) / (MOVE_COLUMN_MIN_WIDTH + gap));
	return Math.max(1, Math.min(sections, fit));
}

// Sections into columns, in order, each to the column with the fewest rows so
// far (a heading counts as two), so Level-Up starts the first and a long
// Machine list gets a column of its own. Each column lists section indexes.
export function balanceMoveColumns(sizes: readonly number[], columns: number): number[][] {
	const filled = Array.from({ length: Math.max(1, columns) }, () => ({ rows: 0, sections: [] as number[] }));
	sizes.forEach((size, i) => {
		const shortest = filled.reduce((a, b) => (b.rows < a.rows ? b : a));
		shortest.sections.push(i);
		shortest.rows += size + 2;
	});
	return filled.map((c) => c.sections).filter((c) => c.length > 0);
}
