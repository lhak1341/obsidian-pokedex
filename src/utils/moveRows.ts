import { FIRST_CATEGORY_GEN, MOVE_VERSION_TABS_BY_GEN } from "../data/constants";
import type { MoveDetail, MoveEntry } from "../data/types";
import { pickRemembered, resolveTabsForGen } from "./generationFallback";
import { resolveMoveForGame, type MoveForGame } from "./moveForGame";

// moveIndex (not the raw position in MoveRow[]) drives MoveBrowser's
// alternating row shade — a plain `tr:nth-child(odd)` would count a divider
// row too, shifting every real move row's shade by one past it. `shown` is
// the move's values in the Shown game, null until its MoveDetail arrives
// (drawn as "…").
export type MoveRow =
	| { kind: "move"; move: MoveEntry; moveIndex: number; shown: MoveForGame | null }
	| { kind: "divider"; level: number };

// Interleaves a synthetic divider row into `moves` right before the first
// move learned past each level in `evolvesAtLevels`, so the table reads as
// "these moves came before the evolution, these after" without a second
// pass over the rendered rows. Only meaningful on the Level-Up tab — the
// only one ordered by level (see normalizeMoves, which sorts level-up moves
// ascending by levelLearnedAt before anything else) — so `isLevelUpTab`
// short-circuits to a plain pass-through otherwise. A level past every
// move's levelLearnedAt still gets its own trailing divider, appended after
// the main pass. `shownOf` gives each move row its values.
export function buildMoveRows(
	moves: MoveEntry[],
	evolvesAtLevels: number[],
	isLevelUpTab: boolean,
	shownOf: (move: MoveEntry) => MoveForGame | null,
): MoveRow[] {
	if (!isLevelUpTab || evolvesAtLevels.length === 0) {
		return moves.map((move, moveIndex) => ({ kind: "move", move, moveIndex, shown: shownOf(move) }));
	}
	const remainingLevels = [...evolvesAtLevels];
	const rows: MoveRow[] = [];
	moves.forEach((move, moveIndex) => {
		while (remainingLevels.length > 0 && move.levelLearnedAt > remainingLevels[0]) {
			rows.push({ kind: "divider", level: remainingLevels.shift()! });
		}
		rows.push({ kind: "move", move, moveIndex, shown: shownOf(move) });
	});
	for (const level of remainingLevels) rows.push({ kind: "divider", level });
	return rows;
}

// Keys are PokeAPI move-learn-method names. "reminder" (Scarlet/Violet,
// Legends: Z-A: learnable from the move reminder with no level) and
// "train" (Pokemon Champions' training menu, the only method that game
// has) appear in one or two games each; a method PokeAPI has that is not
// listed here (form-change, light-ball-egg, ...) shows no tab.
export const MOVE_METHOD_TABS = [
	{ key: "level-up", label: "Level-Up" },
	{ key: "reminder", label: "Reminder" },
	{ key: "machine", label: "Machine" },
	{ key: "egg", label: "Egg" },
	{ key: "tutor", label: "Tutor" },
	{ key: "train", label: "Train" },
] as const;

export type MoveTab = { key: string; label: string };

export interface MoveView {
	versionTabs: MoveTab[];
	// The generation the version tabs came from: activeGen unless the
	// Generation fallback picked another, and activeGen when no generation
	// has moves for this entry.
	shownGen: number;
	version: string | null;
	// Whether the Shown game gives moves a category of their own (the Category
	// column): by shownGen, so a fallback to a later game shows it.
	showCategory: boolean;
	// The Level column: on the Level-Up tab only.
	showLevel: boolean;
	// Every column the table draws (Move, Type, Power, Accuracy, PP, plus
	// Level and Category when shown): what a divider row spans.
	columnCount: number;
	methodTabs: MoveTab[];
	method: string | null;
	// Empty exactly when nothing is taught by a shown method: a non-null
	// method comes from a tab with at least one move, and a null one is not
	// Level-Up, so no divider row stands alone.
	rows: MoveRow[];
}

// Everything MoveBrowser shows, from the movepool and the two Remembered
// tabs (version, method), in the order the panel narrows it: version tabs
// for the Active Gen (with Generation fallback, see resolveTabsForGen) →
// that game's moves → the methods that game teaches this entry anything by
// (so Champions, every move under "train", does not open on an empty
// Level-Up tab) → the remembered method, else the first shown → that
// method's moves → rows with evolution dividers on Level-Up only → each
// row's values in the Shown game (resolveMoveForGame), from `moveDetails`,
// which fills in one move at a time as the movepool loads.
export function resolveMoveView(
	moves: MoveEntry[],
	activeGen: number,
	remembered: { version: string; method: string },
	evolvesAtLevels: number[],
	moveDetails: Record<string, MoveDetail>,
): MoveView {
	const versionsWithMoves = new Set(moves.map((m) => m.versionGroup));
	const versions = resolveTabsForGen(
		MOVE_VERSION_TABS_BY_GEN,
		activeGen,
		(tab) => versionsWithMoves.has(tab.key),
		remembered.version,
	);
	const version = versions.selected?.key ?? null;
	const versionMoves = moves.filter((m) => m.versionGroup === version);

	const methods = new Set(versionMoves.map((m) => m.learnMethod));
	const methodTabs: MoveTab[] = MOVE_METHOD_TABS.filter((tab) => methods.has(tab.key));
	const method = pickRemembered(methodTabs, remembered.method).selected?.key ?? null;
	const shownMoves = versionMoves.filter((m) => m.learnMethod === method);

	const shownGen = versions.gen ?? activeGen;
	const showCategory = shownGen >= FIRST_CATEGORY_GEN;
	const showLevel = method === "level-up";
	// A row exists only under a shown version, so `version` is set whenever
	// this runs.
	const shownOf = (move: MoveEntry): MoveForGame | null => {
		const detail = moveDetails[move.name] as MoveDetail | undefined;
		return detail && version !== null ? resolveMoveForGame(move.name, detail, version) : null;
	};

	return {
		versionTabs: versions.tabs,
		shownGen,
		version,
		showCategory,
		showLevel,
		columnCount: 5 + Number(showLevel) + Number(showCategory),
		methodTabs,
		method,
		rows: buildMoveRows(shownMoves, evolvesAtLevels, showLevel, shownOf),
	};
}
