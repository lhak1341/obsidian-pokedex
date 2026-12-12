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

// The Type filter a Type suggestion turns a chip on in: its selected types,
// and the types it offers (offeredTypes, utils/typing.ts).
export interface TypeFilterState {
	selected: readonly string[];
	offered: readonly string[];
}

// The type a query names exactly ("dark", any case, spaces trimmed), when the
// Type filter offers it and doesn't already hold it. Exact only: a type word
// is also part of names (Darkrai, Rockruff, Steelix, Dragonite), so "dar"
// suggests nothing and those names still match as Pokemon below the
// suggestion. A type not offered is still a type word to typoAllowance, so
// "steel" in a Gen 1-only list suggests nothing and does not fall back to Seel.
export function suggestedType(query: string, filter: TypeFilterState): string | null {
	const word = query.trim().toLowerCase();
	const type = filter.offered.find((t) => t === word);
	return type !== undefined && !filter.selected.includes(type) ? type : null;
}

// The dropdown's entries: the Type suggestion first, then up to `limit`
// Pokemon. `typeFilter` is the caller's Type filter, null for a caller with
// none (QuickSearch on the detail screen), which never suggests a type.
export function quickJumpItems(
	rows: PokedexTableRow[],
	query: string,
	typeFilter: TypeFilterState | null,
	limit = 8,
): QuickJumpItem[] {
	const pokemon = quickJumpMatches(rows, query, limit).map((row): QuickJumpItem => ({ kind: "pokemon", row }));
	const type = typeFilter ? suggestedType(query, typeFilter) : null;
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
