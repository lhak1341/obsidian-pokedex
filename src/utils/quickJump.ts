import { TYPE_NAMES } from "../data/constants";
import type { PokedexTableRow } from "../data/types";
import { matchesSearch, typoMatches } from "./filterPokemon";

// Shared by QuickSearch (detail screen) and FilterBar's own search box
// (browse table) — both need "the first `limit` rows matching this query",
// with an empty query meaning "show nothing" here (unlike matchesSearch's
// own no-op-filter default for the table's live filter).
export function quickJumpMatches(rows: PokedexTableRow[], query: string, limit = 8): PokedexTableRow[] {
	if (!query.trim()) return [];
	const nearMisses = typoMatches(rows, query);
	if (nearMisses === null) return rows.filter((r) => matchesSearch(r, query)).slice(0, limit);
	// Typo tolerance's fallback, fewest typos first (a stable sort keeps dex
	// order within a count).
	return nearMisses.sort((a, b) => a.typos - b.typos).slice(0, limit).map((match) => match.row);
}

// A Quick jump dropdown entry: a Pokemon to open, or a Type suggestion
// (CONTEXT.md) that turns on that Type filter chip.
export type QuickJumpItem =
	| { kind: "pokemon"; row: PokedexTableRow }
	| { kind: "type"; type: string };

// The type a query names exactly ("dark", any case, spaces trimmed), unless
// the Type filter already holds it. Exact only: a type word is also part of
// names (Darkrai, Rockruff, Steelix, Dragonite), so "dar" suggests nothing
// and those names still match as Pokemon below the suggestion.
export function suggestedType(query: string, selectedTypes: readonly string[]): string | null {
	const word = query.trim().toLowerCase();
	const type = TYPE_NAMES.find((t) => t === word);
	return type !== undefined && !selectedTypes.includes(type) ? type : null;
}

// The dropdown's entries: the Type suggestion first, then up to `limit`
// Pokemon. `selectedTypes` is the caller's Type filter, null for a caller
// with none (QuickSearch on the detail screen), which never suggests a type.
export function quickJumpItems(
	rows: PokedexTableRow[],
	query: string,
	selectedTypes: readonly string[] | null,
	limit = 8,
): QuickJumpItem[] {
	const pokemon = quickJumpMatches(rows, query, limit).map((row): QuickJumpItem => ({ kind: "pokemon", row }));
	const type = selectedTypes ? suggestedType(query, selectedTypes) : null;
	return type ? [{ kind: "type", type }, ...pokemon] : pokemon;
}

export type QuickJumpNavResult =
	| { action: "move"; index: number }
	| { action: "select"; index: number }
	| { action: "none" };

// Pure Up/Down/Enter step over a wrapping match list. Escape is deliberately
// not handled here — QuickSearch and FilterBar's own quick-jump dropdown
// diverge on what Escape should do (QuickSearch clears its ephemeral query;
// FilterBar's dropdown dismisses without touching filters.search, the
// table's real live filter), so that decision stays in each caller's own
// keydown handler.
export function stepQuickJumpNav(key: string, activeIndex: number, matchCount: number): QuickJumpNavResult {
	if (matchCount === 0) return { action: "none" };
	if (key === "ArrowDown") return { action: "move", index: (activeIndex + 1) % matchCount };
	if (key === "ArrowUp") return { action: "move", index: (activeIndex - 1 + matchCount) % matchCount };
	if (key === "Enter") return { action: "select", index: activeIndex };
	return { action: "none" };
}
