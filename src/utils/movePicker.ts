import { FIRST_CATEGORY_GEN, TYPE_NAMES } from "../data/constants";
import type { MoveDetail, MoveEntry } from "../data/types";
import { pickRemembered } from "./generationFallback";
import { resolveMoveForGame, type MoveForGame } from "./moveForGame";
import { MOVE_METHOD_TABS, type MoveTab } from "./moveRows";

// A Team member's move picker: the detail screen's move table (MoveBrowser,
// resolveMoveView) for the team's game, with a search across every learn-method
// tab and a type filter. Only the team's game's learnset is offered, so every
// row is a move the species can learn there; no Generation fallback, which
// would offer another game's moves.

// `moveIndex` drives the row shading, as in MoveRow. A "method" row heads a
// tab's matches while searching.
export type MovePickerRow =
	| { kind: "move"; move: MoveEntry; moveIndex: number; shown: MoveForGame | null; taken: boolean }
	| { kind: "method"; key: string; label: string };

// A wide picker draws its rows as two tables side by side, read down the
// first and then the second: half the height, and no gap between a name and
// its numbers. Split at the middle move. A tab's matches cut in two are headed
// again in the second table, and a heading never ends the first.
export function splitMovePickerRows(rows: readonly MovePickerRow[]): MovePickerRow[][] {
	let at = Math.ceil(rows.length / 2);
	if (at > 0 && rows[at - 1].kind === "method") at--;
	const first = rows.slice(0, at);
	const second = rows.slice(at);
	if (first.length === 0 || second.length === 0) return [[...rows]];
	if (second[0].kind === "move") {
		const headings = first.filter((row) => row.kind === "method");
		second.unshift(...headings.slice(-1));
	}
	return [first, second];
}

export interface MovePickerView {
	// The tabs the team's game teaches this member anything by.
	methodTabs: MoveTab[];
	// The tab shown; null while searching, which shows every tab's matches.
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
	rows: MovePickerRow[];
}

export interface MovePickerChoice {
	// The remembered tab; the first shown one when the game has none of it.
	method: string;
	query: string;
	type: string | null;
}

// Lower-case, without spaces or hyphens, so "Thunder Punch", "thunder-punch"
// and "thunderpunch" all match the slug.
const squash = (text: string) => text.toLowerCase().replace(/[\s-]+/g, "");

export function resolveMovePicker(
	learnset: readonly MoveEntry[],
	game: string,
	generation: number,
	choice: MovePickerChoice,
	details: ReadonlyMap<string, MoveDetail | null>,
	taken: readonly string[],
): MovePickerView {
	const gameMoves = learnset.filter((m) => m.versionGroup === game);
	const methods = new Set(gameMoves.map((m) => m.learnMethod));
	const methodTabs: MoveTab[] = MOVE_METHOD_TABS.filter((tab) => methods.has(tab.key));

	const shownOf = (move: MoveEntry): MoveForGame | null => {
		const detail = details.get(move.name);
		return detail ? resolveMoveForGame(move.name, detail, game) : null;
	};
	const shownTypes = new Set(gameMoves.flatMap((m) => shownOf(m)?.type ?? []));
	const typeOptions: string[] = TYPE_NAMES.filter((t) => shownTypes.has(t));
	if (choice.type !== null && !typeOptions.includes(choice.type)) typeOptions.push(choice.type);

	const query = squash(choice.query);
	const searching = query !== "";
	const method = searching ? null : (pickRemembered(methodTabs, choice.method).selected?.key ?? null);
	const tabs = searching ? methodTabs : methodTabs.filter((tab) => tab.key === method);

	let untyped = 0;
	let moveIndex = 0;
	const rows: MovePickerRow[] = [];
	for (const tab of tabs) {
		const matches = gameMoves.flatMap((move) => {
			if (move.learnMethod !== tab.key || !squash(move.name).includes(query)) return [];
			const shown = shownOf(move);
			if (choice.type !== null && shown?.type !== choice.type) {
				if (!shown) untyped++;
				return [];
			}
			return [{ move, shown }];
		});
		if (matches.length === 0) continue;
		if (searching) rows.push({ kind: "method", key: tab.key, label: tab.label });
		for (const { move, shown } of matches) {
			rows.push({ kind: "move", move, moveIndex: moveIndex++, shown, taken: taken.includes(move.name) });
		}
	}

	const showCategory = generation >= FIRST_CATEGORY_GEN;
	const showLevel = rows.some((r) => r.kind === "move" && r.move.learnMethod === "level-up");
	return {
		methodTabs,
		method,
		searching,
		typeOptions,
		untyped,
		showCategory,
		showLevel,
		columnCount: 5 + Number(showLevel) + Number(showCategory),
		rows,
	};
}
