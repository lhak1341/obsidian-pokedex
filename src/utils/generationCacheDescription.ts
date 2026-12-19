// Pure display-decision half of the Settings tab's Generation row (CONTEXT.md)
// — the state half lives in GenerationCacheRows and GenerationCacheController,
// tested there. Icon/tooltip is a function of ONLY actionKind, which holds
// still during a run (a busy row's status isn't re-read until the run's own
// final read). Status text is a function of all
// three inputs since it's the one thing that unifies the idle "X/Y cached."
// template and the in-progress "Caching... X/Y." template that used to be
// two separate string literals in settings.ts.
export function describeGenerationAction(actionKind: "cache" | "refresh"): { icon: string; tooltip: string } {
	return actionKind === "refresh"
		? { icon: "refresh-cw", tooltip: "Re-fetch this generation from PokeAPI, bypassing the cache" }
		: { icon: "download", tooltip: "Prefetch this generation so browsing it is instant" };
}

export function describeGenerationStatus(
	baseDesc: string,
	status: { cached: number; total: number } | null,
	running: { kind: "cache" | "refresh"; loaded: number; total: number } | null,
): string {
	if (running) {
		return `${baseDesc} ${running.kind === "refresh" ? "Refreshing" : "Caching"}... ${running.loaded}/${running.total}.`;
	}
	return status ? `${baseDesc} ${status.cached}/${status.total} cached.` : baseDesc;
}

// The Notice a Cache, Refresh or Delete that rejected shows (the cache
// store's remove can). The row's status is re-read either way.
export function describeGenerationFailureNotice(genName: string, action: "cache" | "refresh" | "delete"): string {
	return action === "delete" ? `Pokedex: couldn't delete ${genName}'s cache.` : `Pokedex: couldn't ${action} ${genName}.`;
}

// The Notice a finished Cache or Refresh run shows. A count, no names: the
// ids that didn't land are fetched again by the next Cache run, which the
// button still offers since the status stays below the total.
export function describeGenerationRunNotice(genName: string, kind: "cache" | "refresh", uncached: number): string {
	const done = `Pokedex: ${genName} ${kind === "refresh" ? "refreshed" : "cached"}`;
	return uncached === 0 ? `${done}.` : `${done}, ${uncached} couldn't be cached. Run Cache again to retry.`;
}
