// Shared by MoveBrowser (move version-group tabs) and FlavorTextPanel
// (flavor-text version tabs): both need "the tabs this entry actually has
// data for, scoped to the currently Active Gen, falling back to the nearest
// other generation's tabs when Active Gen's own data is missing" (e.g.
// viewing a Gen 4 mon with Active Gen set to Gen 3, which has no data for it
// at all). `hasData` is the only thing that differs between callers — move
// tabs check a version-group Set, flavor tabs check a Record for a truthy
// value.
//
// Also reports which generation the tabs came from (`gen`, null when no
// generation has data) and resolves the caller's remembered tab key to a
// selection ("remembered key, else first tab"), so neither caller re-derives
// either: a heading can say which generation it is actually showing, and a
// remembered key that points at a game this entry/generation lacks (after a
// navigation or an Active Gen switch) lands on the first tab. `selectedIndex`
// is 0 when `tabs` is empty, with `selected` null.
export interface ResolvedTabs<T> {
	tabs: T[];
	gen: number | null;
	selected: T | null;
	selectedIndex: number;
}

// The three Remembered tab keys (CONTEXT.md "Remembered tab"). DetailScreen
// owns them, next to its own selectedTab, so they outlive every remount of
// MoveBrowser and FlavorTextPanel (each prev/next load and each phone or rail
// tab switch unmounts both); the panels only resolve them and report a pick.
export interface RememberedTabs {
	moveMethod: string;
	moveVersion: string;
	flavorVersion: string;
}

// A fresh detail screen's keys. "" picks the first flavor tab the entry has.
export const DEFAULT_REMEMBERED_TABS: RememberedTabs = {
	moveMethod: "level-up",
	moveVersion: "firered-leafgreen",
	flavorVersion: "",
};

// The Remembered tab rule on its own: the remembered key when `tabs` has
// it, else the first tab (null, index 0, when `tabs` is empty). The
// remembered key itself is the caller's and is never rewritten here, so a
// later view that has the tab again shows it again. resolveTabsForGen
// applies it to version tabs; resolveMoveView (utils/moveRows.ts) to move
// method tabs, which have no generation fallback.
export function pickRemembered<T extends { key: string }>(
	tabs: readonly T[],
	remembered: string,
): { selected: T | null; selectedIndex: number } {
	const selectedIndex = Math.max(0, tabs.findIndex((tab) => tab.key === remembered));
	return { selected: tabs[selectedIndex] ?? null, selectedIndex };
}

export function resolveTabsForGen<T extends { key: string }>(
	tabsByGen: Record<number, readonly T[]>,
	activeGen: number,
	hasData: (tab: T) => boolean,
	remembered: string,
): ResolvedTabs<T> {
	const pick = (tabs: T[], gen: number | null): ResolvedTabs<T> => ({ tabs, gen, ...pickRemembered(tabs, remembered) });
	const primary = (tabsByGen[activeGen] ?? []).filter(hasData);
	if (primary.length > 0) return pick(primary, activeGen);
	// Falling back to LATEST_GEN specifically used to be a no-op whenever
	// activeGen was already LATEST_GEN (the default Active Gen for every
	// fresh install, and the common case) — this entry's cached data simply
	// doesn't cover the active generation's version group/version (e.g. a
	// moves/flavor-text cache trimmed before this generation's support
	// existed, see PokedexRepository's isStale comments), and retrying the
	// exact same failed lookup just re-fails identically, leaving the panel
	// showing zero tabs and zero rows. Search every other generation instead,
	// nearest to activeGen first (ties broken toward the later generation),
	// so a stale/incomplete cache still surfaces whichever data it actually
	// has rather than going blank.
	const candidates = Object.keys(tabsByGen)
		.map(Number)
		.filter((gen) => gen !== activeGen)
		.sort((a, b) => Math.abs(a - activeGen) - Math.abs(b - activeGen) || b - a);
	for (const gen of candidates) {
		const fallback = (tabsByGen[gen] ?? []).filter(hasData);
		if (fallback.length > 0) return pick(fallback, gen);
	}
	return pick([], null);
}
